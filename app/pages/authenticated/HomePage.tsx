import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router";
import {
  CalendarDays,
  ChevronDown,
  Plus,
  X,
  Trash2,
  Check,
  Minus,
} from "lucide-react";
import { MapCard, colors, icons, names, tint } from "../../components/Map";
import { habit, type Habit } from "../../models/Habit";
import { habits, message } from "../../services/client";
import {
  calendar,
  localDay,
  format,
  samples,
  reductionSample,
} from "../../services/calendar";
type Editor = { h: Habit; day?: string; remove?: boolean };
const demoKey = "dayleaf.demo";
const reductionSeedKey = "dayleaf.demo.reductionSeeded";
export default function Home() {
  const email = useOutletContext<string | null>();
  const [items, set] = useState<Habit[]>(),
    [today, date] = useState(localDay),
    [weeks, range] = useState(53);
  const [modal, edit] = useState<Editor>(),
    [error, show] = useState(""),
    [busy, wait] = useState(false);
  const dates = useMemo(() => calendar(today, weeks), [today, weeks]);
  useEffect(() => {
    const timer = setInterval(() => date(localDay()), 30000);
    async function load() {
      if (email) set(await habits());
      else {
        const today = localDay();
        const data = localStorage.getItem(demoKey);
        const list = data
          ? habit.array().parse(JSON.parse(data))
          : samples(today);
        // Seed once so deleting or renaming the example survives a reload.
        if (!data || !localStorage.getItem(reductionSeedKey)) {
          const sample = reductionSample(today);
          if (
            !list.some(
              (h) => h.name.toLowerCase() === sample.name.toLowerCase(),
            )
          )
            list.splice(1, 0, sample);
        }
        localStorage.setItem(demoKey, JSON.stringify(list));
        localStorage.setItem(reductionSeedKey, "1");
        set(list);
      }
    }
    load().catch((e) => show(message(e)));
    return () => clearInterval(timer);
  }, [email]);
  function open(value?: Editor) {
    show("");
    edit(value);
  }
  async function save({ h, day, remove }: Editor) {
    wait(true);
    show("");
    try {
      let next: Habit[];
      if (email) {
        const path = "/" + h.id;
        next = day
          ? await habits("PUT", path + "/days/" + day, {
              count: h.days[day] ?? 0,
            })
          : remove
            ? await habits("DELETE", path)
            : await habits(h.id ? "PUT" : "POST", h.id ? path : "", {
                name: h.name.trim(),
                color: h.color,
                icon: h.icon,
                weeklyLimit: h.weeklyLimit ?? null,
              });
      } else {
        const updated = {
          ...h,
          name: h.name.trim(),
          id: h.id || crypto.randomUUID(),
        };
        next = !h.id
          ? [...items!, updated]
          : remove
            ? items!.filter((a) => a.id !== h.id)
            : items!.map((a) => (a.id === h.id ? updated : a));
        localStorage.setItem(demoKey, JSON.stringify(next));
      }
      set(next);
      open();
    } catch (e) {
      show(message(e));
    } finally {
      wait(false);
    }
  }
  function create() {
    open({
      h: {
        name: "",
        icon: 0,
        color: (items?.length ?? 0) % 6,
        days: {},
        id: "",
      },
    });
  }
  return (
    <main>
      <section>
        <div>
          <h1>My habits</h1>
          <p>{format(today, { dateStyle: "full" })}</p>
        </div>
        <div className="actions">
          <label className="period">
            <CalendarDays />
            <select
              aria-label="Activity period"
              value={weeks}
              onChange={(e) => range(Number(e.target.value))}
            >
              <option value="53">Last year</option>
              <option value="26">Last 6 months</option>
              <option value="13">Last 3 months</option>
            </select>
            <ChevronDown />
          </label>
          <button
            className="primary"
            onClick={create}
            disabled={!items || busy}
          >
            <Plus />
            New habit
          </button>
        </div>
      </section>
      {!modal && error && (
        <p role="alert">
          {error} <button onClick={() => location.reload()}>Reload</button>
        </p>
      )}
      {items?.map((h) => (
        <MapCard
          key={h.id}
          h={h}
          dates={dates}
          today={today}
          busy={busy}
          edit={(day) => open({ h, day })}
          log={() =>
            save({ h: { ...h, days: { ...h.days, [today]: 1 } }, day: today })
          }
        />
      ))}
      {items?.length === 0 && (
        <article className="empty">
          <CalendarDays />
          <h2>Track your first habit</h2>
          <p>Log today or select a day on the map to add past activity.</p>
          <button className="primary" onClick={create}>
            Add a habit
          </button>
        </article>
      )}
      {modal && (
        <EditorForm
          initial={modal}
          busy={busy}
          error={error}
          close={() => open()}
          save={save}
        />
      )}
    </main>
  );
}
function EditorForm({
  initial,
  busy,
  error,
  close,
  save,
}: {
  initial: Editor;
  busy: boolean;
  error: string;
  close: () => void;
  save: (value: Editor) => void;
}) {
  const [h, set] = useState(initial.h),
    [remove, confirm] = useState(false);
  const [limit, setLimit] = useState(String(h.weeklyLimit ?? 5));
  const reduce = h.weeklyLimit != null;
  const day = initial.day,
    count = day ? (h.days[day] ?? 0) : 0;
  function change(n: number) {
    const days = { ...h.days };
    if (n) days[day!] = n;
    else delete days[day!];
    set({ ...h, days });
  }
  return (
    <dialog
      aria-labelledby="title"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      style={tint(h.color)}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            h: reduce ? { ...h, weeklyLimit: Number(limit) } : h,
            day,
            remove,
          });
        }}
      >
        <div className="top">
          <h2 id="title">
            {remove
              ? "Delete habit?"
              : day
                ? h.name
                : h.id
                  ? "Edit habit"
                  : "New habit"}
          </h2>
          <button
            type="button"
            className="simple"
            onClick={close}
            disabled={busy}
            aria-label="Close"
          >
            <X />
          </button>
        </div>
        {remove ? (
          <p>Delete “{h.name}” and all its activity? This cannot be undone.</p>
        ) : day ? (
          <>
            <p>{format(day, { dateStyle: "full" })}</p>
            {reduce && (
              <p>
                Count each time it happened. Set the count to zero to clear this
                day.
              </p>
            )}
            <div className="counter">
              <button
                type="button"
                aria-label="Subtract one"
                disabled={!count}
                onClick={() => change(count - 1)}
              >
                <Minus />
              </button>
              <strong>
                {count} {reduce ? "occurrence" : "check-in"}
                {count === 1 ? "" : "s"}
              </strong>
              <button
                type="button"
                aria-label="Add one"
                disabled={count >= 99}
                onClick={() => change(count + 1)}
              >
                <Plus />
              </button>
            </div>
          </>
        ) : (
          <>
            <fieldset className="goal-choice">
              <legend>Goal</legend>
              <button
                type="button"
                aria-pressed={!reduce}
                onClick={() => set({ ...h, weeklyLimit: null })}
              >
                Build
              </button>
              <button
                type="button"
                aria-pressed={reduce}
                onClick={() => set({ ...h, weeklyLimit: Number(limit) })}
              >
                Reduce
              </button>
            </fieldset>
            <label>
              Habit name
              <input
                required
                maxLength={60}
                value={h.name}
                onChange={(e) => set({ ...h, name: e.target.value })}
                placeholder={reduce ? "e.g. Sugary drinks" : "e.g. Morning run"}
              />
            </label>
            {reduce && (
              <div className="limit-field">
                <label>
                  Weekly limit
                  <input
                    type="number"
                    required
                    min={0}
                    max={693}
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                  />
                </label>
                <p>
                  Choose a maximum for Monday to Sunday. Lower it as you go, all
                  the way to zero.
                </p>
              </div>
            )}
            {h.id && reduce !== (initial.h.weeklyLimit != null) && (
              <p>Existing counts will be kept and shown under your new goal.</p>
            )}
            <fieldset>
              <legend>Icon</legend>
              {icons.map((Icon, i) => (
                <button
                  type="button"
                  key={i}
                  aria-label={names[i]}
                  aria-pressed={i === h.icon}
                  onClick={() => set({ ...h, icon: i })}
                >
                  <Icon />
                </button>
              ))}
            </fieldset>
            <fieldset>
              <legend>Color</legend>
              {colors.map((color, i) => (
                <button
                  type="button"
                  key={color}
                  aria-label={
                    ["Green", "Purple", "Orange", "Blue", "Pink", "Yellow"][i]
                  }
                  aria-pressed={i === h.color}
                  style={{ background: color, color: "#111" }}
                  onClick={() => set({ ...h, color: i })}
                >
                  {i === h.color && <Check />}
                </button>
              ))}
            </fieldset>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="buttons">
          {h.id && !day && !remove && (
            <button
              type="button"
              className="danger"
              onClick={() => confirm(true)}
            >
              <Trash2 />
              Delete
            </button>
          )}
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            disabled={busy || !h.name.trim()}
            className={remove ? "red" : "primary"}
          >
            {remove ? "Delete habit" : !h.id ? "Create habit" : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
