import {
  index,
  layout,
  route,
  type RouteConfig,
} from "@react-router/dev/routes";
export default [
  layout("pages/authenticated/AuthenticatedLayout.tsx", [
    index("pages/authenticated/HomePage.tsx"),
  ]),
  route("sign-in", "pages/unauthenticated/Access.tsx", { id: "login" }),
  route("sign-up", "pages/unauthenticated/Access.tsx", { id: "registration" }),
] satisfies RouteConfig;
