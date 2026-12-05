import { logout } from "@/core/api/auth-proxy";
import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  return logout(request);
}
