import axios from "axios";
import { habit } from "../models/Habit";
export const api = axios.create({
  baseURL: "/api",
  headers: { "X-Dayleaf": "1" },
});
export function message(error: unknown) {
  return (
    (axios.isAxiosError(error) && error.response?.data.title) ||
    "Could not save or load your data. Please try again."
  );
}
export async function habits(method = "GET", url = "", data?: unknown) {
  return habit
    .array()
    .parse((await api.request({ method, url: "/habits" + url, data })).data);
}
