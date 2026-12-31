import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  ChevronDown,
  Play,
  Plus,
  Check,
  ChartNoAxesColumn,
} from "lucide-react";
import { Brand } from "../../components/Brand";
import { NightValley } from "../../components/NightValley";
import { MapCard, icons } from "../../components/Map";
import { calendar, localDay, samples } from "../../services/calendar";
import "@fontsource-variable/newsreader/wght-italic.css";
import "./landing.css";

function Preview() {
  const [today] = useState(localDay);
  const [habits, setHabits] = useState(() => samples(today));
  const [active, select] = useState(0);
  const habit = habits[active]!;
  function toggle(day = today) {
    const days = { ...habit.days };
    if (days[day]) delete days[day];
    else days[day] = 4;
    setHabits(habits.map((h) => (h === habit ? { ...h, days } : h)));
  }
  return (
    <div className="preview">
      <MapCard
        h={habit}
        dates={calendar(today, 53)}
        today={today}
        edit={toggle}
        log={toggle}
        busy={false}
        previewTabs={
          <div className="samples" role="group" aria-label="Example habits">
            {habits.map((h, i) => {
              const Icon = icons[h.icon]!;
              return (
                <button
                  key={h.id}
                  aria-pressed={i === active}
                  aria-label={h.name}
                  onClick={() => select(i)}
                >
                  <Icon />
                  <span>{h.name}</span>
                </button>
              );
            })}
          </div>
        }
      />
      <p>Pick a habit and tap a square to try it out.</p>
    </div>
  );
}
const steps = [
  {
    icon: Plus,
    title: "Choose a habit",
    text: "Give it a name, a color and an icon. Start with something you can do today, even if it’s just reading one page.",
  },
  {
    icon: Check,
    title: "Log the day",
    text: "Check in with one tap. Do it again and the square gets brighter. Forgot yesterday? Pick the date to fill it in.",
  },
  {
    icon: ChartNoAxesColumn,
    title: "See the pattern",
    text: "Follow your streak and count active days. Zoom out from three months to a year to see what’s sticking.",
  },
];
const questions = [
  [
    "Can I cut back on a habit?",
    "Choose Reduce when you add a habit, set a weekly limit and log each occurrence. You can lower the limit over time without losing past entries.",
  ],
  [
    "What do the colors mean?",
    "Each habit has its own color. An empty square means no check-ins. The four shades show one, two, three, or four or more check-ins on that day.",
  ],
  [
    "What happens if I miss a day?",
    "Your streak resets, but every previous check-in stays on your map. You have until the end of today to keep yesterday’s streak going.",
  ],
  [
    "Can I try Dayleaf without an account?",
    "Yes. Open the demo to create and edit sample habits. Demo edits stay in this browser. Your account starts with a clean slate.",
  ],
  [
    "Can I track habits on different devices?",
    "Yes. Sign in with the same email and password on each device to see your saved habits and check-ins.",
  ],
];
export function Landing() {
  return (
    <div className="landing">
      <div className="scene">
        <NightValley />
        <nav>
          <Brand />
          <div className="links">
            <a href="#how">How it works</a>
            <a href="#faq">FAQ</a>
          </div>
          <div className="entry">
            <Link to="/sign-in">Sign in</Link>
            <Link className="cta" to="/sign-up">
              Get started <ArrowRight />
            </Link>
          </div>
        </nav>
        <div className="pitch">
          <h1>
            Small habits.
            <br />
            <em>Big picture.</em>
          </h1>
          <p>
            Track your habits, follow your streaks, and watch your year fill up
            one square at a time.
          </p>
          <div className="choices">
            <Link className="cta" to="/sign-up">
              Start tracking free <ArrowRight />
            </Link>
            <Link className="explore" to="/demo">
              <Play />
              Try the demo
            </Link>
          </div>
        </div>
      </div>
      <main>
        <Preview />
        <div id="how" className="guide">
          <h2>How it works</h2>
          <div>
            {steps.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
        <div id="faq" className="faq">
          <h2>Common questions</h2>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <div className="closing">
          <h2>What will you do today?</h2>
          <Link to="/sign-up" className="cta">
            Create your account <ArrowRight />
          </Link>
        </div>
      </main>
      <footer className="end">
        <Brand />
        <Link to="/demo">Try the demo</Link>
        <Link to="/sign-in">Sign in</Link>
      </footer>
    </div>
  );
}
