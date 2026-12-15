// apps/backend/common/utils/request-id.util.spec.ts
import { REQUEST_ID_HEADER } from "@common/constants";

import { mintRequestId } from "./request-id.util";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function makeResponse() {
  return { setHeader: jest.fn() };
}

describe("mintRequestId", () => {
  it("mints a UUID and puts it on the response", () => {
    const res = makeResponse();

    const id = mintRequestId(res);

    expect(id).toMatch(UUID);
    expect(res.setHeader).toHaveBeenCalledTimes(1);
    expect(res.setHeader).toHaveBeenCalledWith(REQUEST_ID_HEADER, id);
  });

  it("gives two requests different ids", () => {
    expect(mintRequestId(makeResponse())).not.toBe(
      mintRequestId(makeResponse()),
    );
  });
});
