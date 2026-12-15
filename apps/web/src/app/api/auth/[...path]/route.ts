import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getBackendBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001").replace(
    /\/$/,
    "",
  );
}

async function proxyAuthRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const joinedPath = path.join("/");
  const search = req.nextUrl.search;
  const targetUrl = `${getBackendBaseUrl()}/api/auth/${joinedPath}${search}`;

  const forwardHeaders = new Headers();
  const passthroughHeaders = [
    "accept",
    "accept-language",
    "content-type",
    "cookie",
    "origin",
    "referer",
    "user-agent",
    "x-csrf-token",
    "x-forwarded-for",
  ];
  for (const name of passthroughHeaders) {
    const value = req.headers.get(name);
    if (value) forwardHeaders.set(name, value);
  }
  const host = req.headers.get("host");
  if (host) forwardHeaders.set("x-forwarded-host", host);
  forwardHeaders.set(
    "x-forwarded-proto",
    req.nextUrl.protocol.replace(":", "") || "https",
  );

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await req.arrayBuffer() : undefined;

  const upstream = await fetch(targetUrl, {
    method: req.method,
    headers: forwardHeaders,
    body,
    redirect: "manual",
  });

  const outHeaders = new Headers();
  const singleHeaders = ["location", "content-type", "cache-control"];
  for (const name of singleHeaders) {
    const value = upstream.headers.get(name);
    if (value) outHeaders.set(name, value);
  }

  const setCookies =
    typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : [];
  for (const cookie of setCookies) {
    outHeaders.append("set-cookie", cookie);
  }

  console.log(
    "[auth-proxy]",
    req.method,
    joinedPath,
    "status=",
    upstream.status,
    "setCookies=",
    setCookies.length,
    "location=",
    upstream.headers.get("location") ?? "",
  );

  const isRedirect = upstream.status >= 300 && upstream.status < 400;
  return new Response(isRedirect ? null : upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyAuthRequest(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyAuthRequest(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyAuthRequest(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyAuthRequest(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyAuthRequest(req, context);
}
