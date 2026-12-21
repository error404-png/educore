import { Badge } from "@/components/ui/badge";
import type { TimetableSlotItem } from "@/types/educore";

const DAYS = [
  { num: 1, name: "Monday" },
  { num: 2, name: "Tuesday" },
  { num: 3, name: "Wednesday" },
  { num: 4, name: "Thursday" },
  { num: 5, name: "Friday" },
  { num: 6, name: "Saturday" },
];

export function TimetableGrid({
  slots,
  showClass = false,
  showTeacher = true,
}: {
  slots: TimetableSlotItem[];
  showClass?: boolean;
  showTeacher?: boolean;
}) {
  if (slots.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-slate-400">
        No timetable slots scheduled yet.
      </div>
    );
  }

  const maxDay = Math.max(...slots.map((s) => s.day_of_week), 5);
  const activeDays = DAYS.filter((d) => d.num <= maxDay);
  const periods = Array.from(new Set(slots.map((s) => s.period_number))).sort((a, b) => a - b);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
            <th className="border p-2.5">Period</th>
            {activeDays.map((d) => (
              <th key={d.num} className="border p-2.5">
                {d.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((p) => {
            const sample = slots.find((s) => s.period_number === p);
            return (
              <tr key={p}>
                <td className="border bg-slate-50/70 p-2.5 font-medium text-slate-700">
                  <p>Period {p}</p>
                  {sample && (
                    <p className="text-[10px] text-slate-400">
                      {sample.start_time}–{sample.end_time}
                    </p>
                  )}
                </td>
                {activeDays.map((d) => {
                  const cellSlots = slots.filter(
                    (s) => s.day_of_week === d.num && s.period_number === p,
                  );
                  return (
                    <td key={d.num} className="border p-2 align-top">
                      {cellSlots.length === 0 ? (
                        <span className="text-[11px] text-slate-300">—</span>
                      ) : (
                        <div className="space-y-1.5">
                          {cellSlots.map((slot) => (
                            <div
                              key={slot.id}
                              className="rounded-md border border-indigo-100 bg-indigo-50/60 p-1.5"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-semibold text-indigo-950">{slot.subject_name}</span>
                                <Badge variant="outline" className="bg-white px-1 py-0 text-[9px]">
                                  {slot.subject_code}
                                </Badge>
                              </div>
                              {showClass && (
                                <p className="text-[10px] font-medium text-slate-600">{slot.class_name}</p>
                              )}
                              {showTeacher && (
                                <p className="text-[10px] text-slate-500">{slot.teacher_name}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
