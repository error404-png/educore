import { useState } from "react";
import { Clock, MapPin, User } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TimetableSlotItem } from "@/types/educore";

const DAYS = [
  { num: 1, name: "Monday", short: "Mon" },
  { num: 2, name: "Tuesday", short: "Tue" },
  { num: 3, name: "Wednesday", short: "Wed" },
  { num: 4, name: "Thursday", short: "Thu" },
  { num: 5, name: "Friday", short: "Fri" },
  { num: 6, name: "Saturday", short: "Sat" },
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
  const todayJs = new Date().getDay();
  const initialDay = todayJs >= 1 && todayJs <= 5 ? todayJs : 1;
  const [selectedDay, setSelectedDay] = useState<number>(initialDay);

  if (slots.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        No timetable slots scheduled yet.
      </div>
    );
  }

  const maxDay = Math.max(...slots.map((s) => s.day_of_week), 5);
  const activeDays = DAYS.filter((d) => d.num <= maxDay);
  const periods = Array.from(new Set(slots.map((s) => s.period_number))).sort((a, b) => a - b);
  const activeDayNumber = activeDays.some((d) => d.num === selectedDay) ? selectedDay : activeDays[0].num;
  const daySlots = slots
    .filter((s) => s.day_of_week === activeDayNumber)
    .sort((a, b) => a.period_number - b.period_number);

  return (
    <>
      {/* Mobile Interactive Day-Card View */}
      <div className="space-y-3 md:hidden">
        <div className="no-scrollbar touch-scroll flex gap-1.5 overflow-x-auto pb-1">
          {activeDays.map((d) => {
            const active = d.num === activeDayNumber;
            const count = slots.filter((s) => s.day_of_week === d.num).length;
            return (
              <button
                key={d.num}
                type="button"
                onClick={() => setSelectedDay(d.num)}
                className={cn(
                  "flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                <span>{d.short}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px]",
                    active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-background text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {daySlots.length === 0 ? (
            <div className="rounded-xl border border-dashed p-5 text-center text-xs text-muted-foreground">
              No classes scheduled for this day.
            </div>
          ) : (
            daySlots.map((slot) => (
              <div
                key={slot.id}
                className="rounded-xl border bg-card p-3.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-primary">
                      <Clock className="h-3 w-3" />
                      <span>
                        Period {slot.period_number} • {slot.start_time}–{slot.end_time}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-foreground">{slot.subject_name}</p>
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {slot.subject_code}
                  </Badge>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {showClass && <span className="font-medium text-foreground">{slot.class_name}</span>}
                  {showTeacher && (
                    <span className="flex items-center gap-1">
                      <User className="h-3 w-3" />
                      {slot.teacher_name}
                    </span>
                  )}
                  {slot.room_number && (
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {slot.room_number}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Desktop Weekly Matrix */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b bg-muted/60 text-[11px] uppercase text-muted-foreground">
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
                  <td className="border bg-muted/40 p-2.5 font-medium text-foreground">
                    <p>Period {p}</p>
                    {sample && (
                      <p className="text-[10px] text-muted-foreground">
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
                          <span className="text-[11px] text-muted-foreground/50">—</span>
                        ) : (
                          <div className="space-y-1.5">
                            {cellSlots.map((slot) => (
                              <div
                                key={slot.id}
                                className="rounded-md border bg-muted/40 p-1.5"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-semibold text-foreground">{slot.subject_name}</span>
                                  <Badge variant="outline" className="px-1 py-0 text-[9px]">
                                    {slot.subject_code}
                                  </Badge>
                                </div>
                                {showClass && (
                                  <p className="text-[10px] font-medium text-muted-foreground">{slot.class_name}</p>
                                )}
                                {showTeacher && (
                                  <p className="text-[10px] text-muted-foreground">{slot.teacher_name}</p>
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
    </>
  );
}
