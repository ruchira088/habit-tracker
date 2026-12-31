import { Links, Meta, Outlet, Scripts } from "react-router";
import "@fontsource-variable/dm-sans/index.css";
import "./app.css";
export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/leaf.svg" />
        <meta
          name="description"
          content="Track daily habits with Dayleaf. Log check-ins, follow streaks and see a year of progress on a color-coded calendar for each habit."
        />
        <title>Dayleaf · Habit tracker</title>
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
export default function Root() {
  return <Outlet />;
}
export function HydrateFallback() {
  return <p className="loading">Loading Dayleaf…</p>;
}
