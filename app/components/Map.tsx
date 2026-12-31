import { useLayoutEffect, useRef } from "react";
import {
  BookOpen,
  Footprints,
  Flower2,
  Dumbbell,
  Droplets,
  Music,
  Heart,
  PenLine,
  Bike,
  Sun,
  Apple,
  Code,
  Ellipsis,
  Check,
  Flame,
  CalendarCheck,
  Plus,
} from "lucide-react";
import type { Habit } from "../models/Habit";
import { format, streak, reductionWeek, shift } from "../services/calendar";
export const icons = [
  Footprints,
  BookOpen,
  Flower2,
  Dumbbell,
  Droplets,
  Music,
  Heart,
  PenLine,
  Bike,
  Sun,
  Apple,
  Code,
];
export const names = [
  "Walk",
  "Read",
  "Meditate",
  "Lift",
  "Water",
  "Music",
  "Heart",
  "Write",
  "Cycle",
  "Sun",
  "Nutrition",
  "Code",
];
export const colors = [
  "#49db90",
  "#a78afa",
  "#ff9959",
  "#59bbff",
  "#f279aa",
  "#e4c953",
];
export const tint = (i: number) =>
  ({ "--accent": colors[i] }) as React.CSSProperties;
export function MapCard({
  h,
  dates,
  today,
  edit,
  log,
  busy,
  previewTabs,
}: {
  h: Habit;
  dates: string[];
  today: string;
  edit: (day?: string) => void;
  log: () => void;
  busy: boolean;
  previewTabs?: React.ReactNode;
}) {
  const Icon = icons[h.icon]!,
    done = h.days[today],
    scroll = useRef<HTMLDivElement>(null);
  const reduce = h.weeklyLimit != null;
  const weeks = dates.length / 7;
  useLayoutEffect(() => {
    const el = scroll.current!;
    el.scrollLeft = el.scrollWidth;
  }, [weeks, today]);
  const total = dates.filter((d) => h.days[d]).length;
  return (
    <article style={tint(h.color)}>
      <div className="top">
        {previewTabs ?? (
          <>
            <span className="symbol">
              <Icon />
            </span>
            <h2>{h.name}</h2>
          </>
        )}
        <button
          className={"log " + (done && !reduce ? "done" : "")}
          disabled={busy}
          onClick={() => (done ? edit(today) : log())}
        >
          {reduce ? (
            done ? (
              `Today · ${done}`
            ) : (
              <>
                <Plus />
                Log occurrence
              </>
            )
          ) : (
            <>
              {done ? <Check /> : <Plus />}
              {done ? "Logged" : "Log today"}
            </>
          )}
        </button>
        {!previewTabs && (
          <button
            className="simple"
            aria-label={"Edit " + h.name}
            onClick={() => edit()}
          >
            <Ellipsis />
          </button>
        )}
      </div>
      {h.weeklyLimit != null && (
        <ReductionSummary
          days={h.days}
          today={today}
          limit={h.weeklyLimit}
          edit={() => edit()}
        />
      )}
      <div className="scroll" ref={scroll}>
        <div
          className="map"
          style={{ "--weeks": weeks } as React.CSSProperties}
        >
          <div className="weekdays">
            <span>Mon</span>
            <span>Wed</span>
            <span>Fri</span>
          </div>
          <div className="months">
            {dates.map((d, i) =>
              i % 7 === 0 &&
              (i === 0 || d.slice(0, 7) !== dates[i - 7]?.slice(0, 7)) &&
              i < dates.length - 7 &&
              !(i === 0 && Number(d.slice(-2)) > 20) ? (
                <span key={d} style={{ gridColumn: i / 7 + 1 }}>
                  {format(d, { month: "short" })}
                </span>
              ) : null,
            )}
          </div>
          <div className="cells">
            {dates.map((d, index) => {
              if (d > today) return <span key={d} />;
              const count = h.days[d] ?? 0,
                label =
                  format(d, { dateStyle: "medium" }) +
                  " · " +
                  count +
                  (reduce ? " occurrence" : " check-in") +
                  (count === 1 ? "" : "s");
              return (
                <button
                  key={d}
                  title={label}
                  tabIndex={d === today ? 0 : -1}
                  onKeyDown={(event) => {
                    const offsets: Record<string, number> = {
                      ArrowLeft: -7,
                      ArrowRight: 7,
                      ArrowUp: -1,
                      ArrowDown: 1,
                    };
                    const delta = offsets[event.key];
                    if (!delta) return;
                    event.preventDefault();
                    const target =
                      event.currentTarget.parentElement?.children[
                        index + delta
                      ];
                    if (target instanceof HTMLButtonElement) target.focus();
                  }}
                  aria-label={h.name + ", " + label}
                  className={
                    "square l" +
                    Math.min(4, count) +
                    (d === today ? " today" : "")
                  }
                  onClick={() => edit(d)}
                />
              );
            })}
          </div>
        </div>
      </div>
      <footer>
        {reduce ? (
          <span>
            <CalendarCheck />
            <b>{dates.reduce((sum, d) => sum + (h.days[d] ?? 0), 0)}</b> logged
            in view
          </span>
        ) : (
          <>
            <span>
              <Flame />
              <b>{streak(h.days, today)}</b> day streak
            </span>
            <span>
              <CalendarCheck />
              <b>{total}</b> {total === 1 ? "active day" : "active days"}
            </span>
          </>
        )}
        <div className="legend">
          {reduce ? "Fewer" : "Less"}
          {[0, 1, 2, 3, 4].map((n) => (
            <i
              key={n}
              className={"square l" + n}
              title={n === 4 ? "4+" : String(n)}
            />
          ))}
          More
        </div>
      </footer>
    </article>
  );
}

function ReductionSummary({
  days,
  today,
  limit,
  edit,
}: {
  days: Habit["days"];
  today: string;
  limit: number;
  edit: () => void;
}) {
  const { current, previous, start, end } = reductionWeek(days, today);
  const short = (day: string) =>
    format(day, { month: "short", day: "numeric" });
  const priorRange =
    start === today
      ? short(shift(today, -7))
      : short(shift(start, -7)) + " – " + short(shift(today, -7));
  return (
    <div className="reduction">
      <div>
        <b>Reduce · {current} logged</b>
        <small>
          {short(start)} – {short(end)}
          {current > limit && (
            <span className="over"> · {current - limit} over limit</span>
          )}
        </small>
      </div>
      <p>
        {previous && current ? (
          <>
            <b>
              {current === previous
                ? "Same count as"
                : Math.abs(current - previous) +
                  (current < previous ? " fewer than" : " more than")}
            </b>{" "}
            last week
          </>
        ) : previous ? (
          "Last week"
        ) : (
          "No previous entries"
        )}
        <small>
          {priorRange} · {previous} logged
        </small>
      </p>
      <button onClick={edit}>Weekly limit · {limit}</button>
    </div>
  );
}
