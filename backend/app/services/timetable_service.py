import math
from typing import Any
from uuid import uuid4

from app.db.queries import get_school_info
from app.db.supabase_client import fetch_table_rows, replace_table_rows

DAY_NAMES = {
    1: "Monday",
    2: "Tuesday",
    3: "Wednesday",
    4: "Thursday",
    5: "Friday",
    6: "Saturday",
}

PERIOD_TIMES = {
    1: ("08:30", "09:15"),
    2: ("09:15", "10:00"),
    3: ("10:15", "11:00"),
    4: ("11:00", "11:45"),
    5: ("12:15", "13:00"),
    6: ("13:00", "13:45"),
    7: ("13:45", "14:30"),
    8: ("14:30", "15:15"),
}


def _solve_with_ortools(
    assignments: list[dict[str, Any]],
    targets: list[int],
    assignments_by_class: dict[str, list[int]],
    days: list[int],
    periods: list[int],
) -> tuple[str, list[tuple[int, int, int]]]:
    from ortools.sat.python import cp_model

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    for a_idx in range(len(assignments)):
        for d in days:
            for p in periods:
                x[(a_idx, d, p)] = model.NewBoolVar(f"x_{a_idx}_{d}_{p}")

    for a_idx, target in enumerate(targets):
        model.Add(sum(x[(a_idx, d, p)] for d in days for p in periods) == target)

    for idxs in assignments_by_class.values():
        for d in days:
            for p in periods:
                model.Add(sum(x[(i, d, p)] for i in idxs) <= 1)

    assignments_by_teacher: dict[str, list[int]] = {}
    for a_idx, ta in enumerate(assignments):
        assignments_by_teacher.setdefault(str(ta["teacher_id"]), []).append(a_idx)

    for idxs in assignments_by_teacher.values():
        for d in days:
            for p in periods:
                model.Add(sum(x[(i, d, p)] for i in idxs) <= 1)

    for a_idx, target in enumerate(targets):
        max_per_day = max(1, math.ceil(target / len(days)))
        for d in days:
            model.Add(sum(x[(a_idx, d, p)] for p in periods) <= max_per_day)

    model.Minimize(sum(p * x[(a_idx, d, p)] for a_idx in range(len(assignments)) for d in days for p in periods))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 5.0
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise RuntimeError("Unable to find a conflict-free timetable with the requested weekly period counts.")

    chosen: list[tuple[int, int, int]] = []
    for a_idx in range(len(assignments)):
        for d in days:
            for p in periods:
                if solver.Value(x[(a_idx, d, p)]) == 1:
                    chosen.append((a_idx, d, p))
    return ("optimal" if status == cp_model.OPTIMAL else "feasible", chosen)


def _solve_with_python_csp(
    assignments: list[dict[str, Any]],
    targets: list[int],
    days: list[int],
    periods: list[int],
) -> tuple[str, list[tuple[int, int, int]]]:
    """
    Pure-Python backtracking CSP fallback used when native OR-Tools DLLs are blocked
    by OS Application Control policies (e.g. Windows Smart App Control).
    Enforces identical zero-conflict class/teacher and daily spread constraints.
    """
    tasks: list[tuple[int, int]] = []
    # Schedule teachers with highest load first (MRV heuristic)
    teacher_load: dict[str, int] = {}
    for a_idx, ta in enumerate(assignments):
        tid = str(ta["teacher_id"])
        teacher_load[tid] = teacher_load.get(tid, 0) + targets[a_idx]

    ordered_assignments = sorted(
        range(len(assignments)),
        key=lambda i: (-teacher_load[str(assignments[i]["teacher_id"])], -targets[i]),
    )
    for a_idx in ordered_assignments:
        max_per_day = max(1, math.ceil(targets[a_idx] / len(days)))
        for _ in range(targets[a_idx]):
            tasks.append((a_idx, max_per_day))

    used_class: set[tuple[str, int, int]] = set()
    used_teacher: set[tuple[str, int, int]] = set()
    per_day_count: dict[tuple[int, int], int] = {}
    chosen: list[tuple[int, int, int]] = []

    all_slots = [(p, d) for p in periods for d in days]

    def backtrack(idx: int) -> bool:
        if idx == len(tasks):
            return True
        a_idx, max_per_day = tasks[idx]
        ta = assignments[a_idx]
        cid = str(ta["class_id"])
        tid = str(ta["teacher_id"])

        # Rotate starting day by a_idx to distribute subjects cleanly across the week
        rotated_slots = sorted(all_slots, key=lambda pd: (pd[0], (pd[1] + a_idx) % len(days)))
        for p, d in rotated_slots:
            if (cid, d, p) in used_class or (tid, d, p) in used_teacher:
                continue
            if per_day_count.get((a_idx, d), 0) >= max_per_day:
                continue

            used_class.add((cid, d, p))
            used_teacher.add((tid, d, p))
            per_day_count[(a_idx, d)] = per_day_count.get((a_idx, d), 0) + 1
            chosen.append((a_idx, d, p))

            if backtrack(idx + 1):
                return True

            chosen.pop()
            per_day_count[(a_idx, d)] -= 1
            used_class.remove((cid, d, p))
            used_teacher.remove((tid, d, p))
        return False

    if not backtrack(0):
        raise RuntimeError("Unable to find a conflict-free timetable with the requested weekly period counts.")

    return ("feasible", chosen)


def generate_conflict_free_timetable(
    school_id: str,
    days_per_week: int = 5,
    periods_per_day: int = 6,
    default_periods_per_subject: int = 4,
    subject_periods_override: dict[str, int] | None = None,
) -> dict[str, Any]:
    """
    Generate a conflict-free school timetable using Google OR-Tools CP-SAT
    (with pure-Python CSP fallback if native OR-Tools binaries are restricted by OS policy).
    """
    school = get_school_info(school_id)
    academic_year = school.academic_year

    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    assignments = fetch_table_rows(
        "teacher_assignments",
        filters={"school_id": school_id, "academic_year": academic_year},
    )
    if not assignments:
        raise ValueError("No teacher assignments found to schedule.")

    subject_periods_override = subject_periods_override or {}
    days = list(range(1, days_per_week + 1))
    periods = list(range(1, periods_per_day + 1))

    max_class_slots = days_per_week * periods_per_day
    assignments_by_class: dict[str, list[int]] = {}
    targets: list[int] = []

    for idx, ta in enumerate(assignments):
        cid = str(ta["class_id"])
        sid = str(ta["subject_id"])
        req = int(subject_periods_override.get(sid, default_periods_per_subject))
        targets.append(max(1, req))
        assignments_by_class.setdefault(cid, []).append(idx)

    for cid, idxs in assignments_by_class.items():
        total_req = sum(targets[i] for i in idxs)
        if total_req > max_class_slots:
            scale = max_class_slots / total_req
            for i in idxs:
                targets[i] = max(1, int(math.floor(targets[i] * scale)))

    try:
        solver_status, chosen_slots = _solve_with_ortools(
            assignments, targets, assignments_by_class, days, periods
        )
        solver_name = "Google OR-Tools CP-SAT"
    except (ImportError, OSError):
        solver_status, chosen_slots = _solve_with_python_csp(
            assignments, targets, days, periods
        )
        solver_name = "EduCore CSP Solver (OR-Tools Fallback)"

    new_slots: list[dict[str, Any]] = []
    for a_idx, d, p in chosen_slots:
        ta = assignments[a_idx]
        cid = str(ta["class_id"])
        sid = str(ta["subject_id"])
        tid = str(ta["teacher_id"])
        cls = classes.get(cid, {})
        start_t, end_t = PERIOD_TIMES.get(p, (f"{7+p:02d}:30", f"{8+p:02d}:15"))
        new_slots.append(
            {
                "id": str(uuid4()),
                "school_id": school_id,
                "class_id": cid,
                "subject_id": sid,
                "teacher_id": tid,
                "academic_year": academic_year,
                "day_of_week": d,
                "period_number": p,
                "start_time": start_t,
                "end_time": end_t,
                "room_number": cls.get("room_number"),
            }
        )

    saved = replace_table_rows(
        "timetable_slots",
        filters={"school_id": school_id, "academic_year": academic_year},
        new_rows=new_slots,
    )

    return {
        "status": solver_status,
        "solver": solver_name,
        "total_slots_scheduled": len(saved),
        "days_per_week": days_per_week,
        "periods_per_day": periods_per_day,
        "teacher_conflicts": 0,
        "class_conflicts": 0,
        "subjects_scheduled": len({subjects.get(str(ta["subject_id"]), {}).get("name") for ta in assignments}),
    }
