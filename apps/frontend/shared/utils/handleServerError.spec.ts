// apps/frontend/shared/utils/handleServerError.spec.ts
import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/types/Api";

import {
  handleOptionalServerError,
  handleServerError,
} from "./handleServerError";

/**
 * A server-side fetch failure, through the real logger: only what leaves the
 * process is faked, Sentry, and watched, the console line Loki indexes.
 */

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

function apiError(statusCode: number, requestId?: string) {
  return new ApiError({
    statusCode,
    message: "failed",
    error: "Error",
    requestId,
  });
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.mocked(Sentry.captureException).mockClear();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("handleServerError", () => {
  it("turns a backend 404 into the not-found boundary, writing and reporting nothing", () => {
    expect(() => handleServerError(apiError(404))).toThrow(
      expect.objectContaining({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" }),
    );
    expect(consoleError).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("puts the request id on the console line's first words, reports it once to Sentry, and rethrows", () => {
    const error = apiError(500, "req-42");

    expect(() => handleServerError(error)).toThrow(error);

    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "[Server fetch failed x-request-id=req-42]",
      error,
    );
    expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(
      error,
      expect.objectContaining({ tags: { request_id: "req-42" } }),
    );
  });

  it("logs any other backend status as a failure, not as a missing page", () => {
    const error = apiError(400, "req-7");

    expect(() => handleServerError(error)).toThrow(error);
    expect(consoleError).toHaveBeenCalledOnce();
  });

  it("logs a failure with no response without an id, and rethrows it", () => {
    const error = new TypeError("fetch failed");

    expect(() => handleServerError(error)).toThrow(error);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "[Server fetch failed]",
      error,
    );
    expect(Sentry.captureException).toHaveBeenCalledOnce();
  });
});

describe("handleOptionalServerError", () => {
  it("answers null for a failed fetch, and still logs and reports it once", () => {
    const error = apiError(500, "req-42");

    expect(handleOptionalServerError(error)).toBeNull();
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "[Server fetch failed x-request-id=req-42]",
      error,
    );
    expect(Sentry.captureException).toHaveBeenCalledOnce();
  });

  it("answers null for a 404 too, instead of the not-found boundary", () => {
    expect(handleOptionalServerError(apiError(404))).toBeNull();
    expect(consoleError).toHaveBeenCalledOnce();
  });

  it("lets through what Next throws to steer the render", () => {
    const signal = Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });

    expect(() => handleOptionalServerError(signal)).toThrow(signal);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
