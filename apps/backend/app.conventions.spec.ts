// apps/backend/app.conventions.spec.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { PaginationQueryDto } from "@common/dto";
import { applyApiPrefix, createOpenApiDocument } from "@common/utils";
import type { INestApplication } from "@nestjs/common";
import { ROUTE_ARGS_METADATA } from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum";
import { ModulesContainer } from "@nestjs/core";
import { DECORATORS } from "@nestjs/swagger";
import { Test } from "@nestjs/testing";
import { plainToInstance } from "class-transformer";
import { getMetadataStorage, validate } from "class-validator";

import { AppModule } from "./app.module";
import {
  Category,
  CompetitionLevel,
  Gender,
  MAX_SEARCH_LENGTH,
  METRICS_PATH,
} from "./common/constants";

/**
 * Query properties that must carry @IsEnum against exactly this value set,
 * wherever a query DTO declares them. Each must exist on some query DTO, or it
 * asserts nothing (checked below).
 */
const ENUM_PROPS: Record<string, readonly string[]> = {
  category: Object.values(Category),
  gender: Object.values(Gender),
  level: Object.values(CompetitionLevel),
};

type ValidationMetadata = ReturnType<
  ReturnType<typeof getMetadataStorage>["getTargetValidationMetadatas"]
>[number];

/** What `design:paramtypes` reports for a parameter with no DTO class. */
const PRIMITIVES = new Set<unknown>([Object, String, Number, Boolean]);

interface OpenApiOperation {
  responses?: Record<
    string,
    { content?: Record<string, { schema?: unknown }> }
  >;
  parameters?: { in?: string }[];
}

/**
 * The committed `docs/openapi.json`, read once. The response-side checks read
 * it rather than a document built here: the @nestjs/swagger CLI plugin runs
 * for `nest build` and not under ts-jest, so only the committed file is what
 * consumers get.
 */
const COMMITTED = (() => {
  const path = resolve(__dirname, "../../docs/openapi.json");
  const document = JSON.parse(readFileSync(path, "utf8")) as {
    paths?: Record<string, Record<string, OpenApiOperation>>;
    components?: { schemas?: Record<string, unknown> };
  };
  const paths = document.paths ?? {};
  const schemas = document.components?.schemas ?? {};
  // An empty read would make every response-side check pass vacuously.
  if (Object.keys(paths).length === 0 || Object.keys(schemas).length === 0) {
    throw new Error(`No paths or component schemas found in ${path}`);
  }
  return { paths, schemas };
})();

interface QueryArg {
  controller: string;
  controllerClass: NewableFunction;
  handler: string;
  metatype: unknown;
  pipes: unknown[];
}

/** Every @Query() argument of every controller handler in the app. */
function collectQueryArgs(app: INestApplication): QueryArg[] {
  const controllers = [...app.get(ModulesContainer).values()]
    .flatMap((module) => [...module.controllers.values()])
    .map((wrapper) => wrapper.metatype)
    .filter((metatype): metatype is NewableFunction => Boolean(metatype));

  return controllers.flatMap((metatype) => {
    const prototype = metatype.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(prototype)
      .filter(
        (name) =>
          name !== "constructor" && typeof prototype[name] === "function",
      )
      .flatMap((handler) => {
        const routeArgs =
          (Reflect.getMetadata(ROUTE_ARGS_METADATA, metatype, handler) as
            | Record<string, { index: number; pipes: unknown[] }>
            | undefined) ?? {};
        const paramtypes =
          (Reflect.getMetadata(
            "design:paramtypes",
            metatype.prototype,
            handler,
          ) as unknown[]) ?? [];

        return Object.entries(routeArgs)
          .filter(
            ([key]) =>
              Number(key.split(":")[0]) === (RouteParamtypes.QUERY as number),
          )
          .map(([, value]) => ({
            controller: metatype.name,
            controllerClass: metatype,
            handler,
            metatype: paramtypes[value.index],
            pipes: value.pipes ?? [],
          }));
      });
  });
}

/** class-validator's metadata for a DTO class, inherited properties included. */
function validationMetadata(target: NewableFunction): ValidationMetadata[] {
  return getMetadataStorage().getTargetValidationMetadatas(
    target as never,
    "",
    false,
    false,
  );
}

/** A constraint's name: custom decorators set `name`, built-in ones `type`. */
function constraintName(meta: ValidationMetadata): string {
  return (meta as unknown as { name?: string }).name ?? meta.type;
}

function validatedProps(target: NewableFunction): string[] {
  return [
    ...new Set(validationMetadata(target).map((meta) => meta.propertyName)),
  ];
}

/**
 * The values an @IsEnum on this property validates against (class-validator
 * keeps the enum object in `constraints[0]`), or null without an @IsEnum.
 */
function enumValidatedAgainst(
  target: NewableFunction,
  property: string,
): string[] | null {
  const meta = validationMetadata(target).find(
    (m) => m.propertyName === property && constraintName(m) === "isEnum",
  );
  const declared = meta?.constraints?.[0] as Record<string, string> | undefined;
  return declared ? Object.values(declared) : null;
}

/**
 * Names of the query parameters a handler declares with @ApiQuery.
 * @nestjs/swagger keeps @ApiParam and @ApiBody in the same array, tagged by
 * `in`.
 */
function apiQueryNamesOfHandler(
  metatype: NewableFunction,
  handlerName: string,
): string[] {
  const prototype = metatype.prototype as Record<string, object>;
  const declared =
    (Reflect.getMetadata(DECORATORS.API_PARAMETERS, prototype[handlerName]!) as
      | { name?: string; in?: string }[]
      | undefined) ?? [];

  return declared
    .filter((param) => param.in === "query" && typeof param.name === "string")
    .map((param) => param.name as string);
}

/**
 * Property names a DTO class documents to Swagger, inherited ones included:
 * `API_MODEL_PROPERTIES_ARRAY` sits on each declaring prototype without
 * merging, and a property can carry validators but no Swagger decorator.
 */
function documentedProps(target: NewableFunction): string[] {
  const names = new Set(validatedProps(target));

  let prototype: object | null = target.prototype as object;
  while (prototype && prototype !== Object.prototype) {
    const declared =
      (Reflect.getOwnMetadata(
        DECORATORS.API_MODEL_PROPERTIES_ARRAY,
        prototype,
      ) as string[] | undefined) ?? [];
    for (const key of declared) names.add(key.replace(/^:/, ""));
    prototype = Object.getPrototypeOf(prototype) as object | null;
  }

  return [...names];
}

interface SuccessResponse {
  path: string;
  status: string;
  /** The enveloped `data` schema, or undefined if not documented as one. */
  data: Record<string, unknown> | undefined;
  isList: boolean;
  has404: boolean;
  pathParams: number;
}

/** The `data` schema of a `{ data }` envelope, or undefined for anything else. */
function envelopedData(schema: unknown): Record<string, unknown> | undefined {
  const envelope = schema as {
    type?: string;
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
  } | null;
  if (envelope?.type !== "object" || !envelope.properties) return undefined;
  if (
    Object.keys(envelope.properties).length !== 1 ||
    !envelope.required?.includes("data")
  ) {
    return undefined;
  }
  return envelope.properties.data;
}

/** Every 2xx response of every operation in the committed document. */
const SUCCESS_RESPONSES: SuccessResponse[] = Object.entries(
  COMMITTED.paths,
).flatMap(([path, operations]) =>
  Object.values(operations).flatMap((operation) => {
    const responses = operation.responses ?? {};
    const pathParams = (operation.parameters ?? []).filter(
      (parameter) => parameter.in === "path",
    ).length;

    return Object.entries(responses)
      .filter(([status]) => status.startsWith("2"))
      .map(([status, response]) => {
        const data = envelopedData(
          response.content?.["application/json"]?.schema ?? null,
        );
        return {
          path,
          status,
          data,
          // An array, or a page of one.
          isList:
            data !== undefined &&
            (data.type === "array" ||
              JSON.stringify(data).includes(
                "#/components/schemas/PaginatedResponseDto",
              )),
          has404: "404" in responses,
          pathParams,
        };
      });
  }),
);

/** `Name.prop` for every property carrying `nullable: true`. */
function nullableProps(schemas: Record<string, unknown>): Set<string> {
  const found = new Set<string>();
  for (const [name, schema] of Object.entries(schemas)) {
    const properties = (schema as { properties?: Record<string, unknown> })
      .properties;
    for (const [prop, propSchema] of Object.entries(properties ?? {})) {
      if ((propSchema as { nullable?: boolean } | null)?.nullable === true) {
        found.add(`${name}.${prop}`);
      }
    }
  }
  return found;
}

/**
 * `Name.path` for every property documented as an inline object with its own
 * `properties` rather than a `$ref`, through arrays and nested properties.
 */
function collectInlineObjectProps(name: string, schema: unknown): string[] {
  const offenders: string[] = [];

  const walk = (node: unknown, path: string): void => {
    if (typeof node !== "object" || node === null) return;
    const shape = node as {
      type?: string;
      items?: unknown;
      properties?: Record<string, unknown>;
    };

    if (shape.type === "array" && shape.items) {
      walk(shape.items, `${path}[]`);
      return;
    }
    if (shape.type === "object" && shape.properties) {
      offenders.push(`${name}.${path}`);
    }
    for (const [key, child] of Object.entries(shape.properties ?? {})) {
      walk(child, `${path}.${key}`);
    }
  };

  const properties = (schema as { properties?: Record<string, unknown> })
    .properties;
  for (const [prop, propSchema] of Object.entries(properties ?? {})) {
    walk(propSchema, prop);
  }
  return offenders;
}

describe("API conventions", () => {
  let app: INestApplication;
  let queryArgs: QueryArg[];
  let queryDtos: { name: string; cls: NewableFunction }[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    // main.ts applies the prefix before building the document; so must this.
    applyApiPrefix(app);
    queryArgs = collectQueryArgs(app);

    const seen = new Map<string, NewableFunction>();
    for (const arg of queryArgs) {
      const cls = arg.metatype as NewableFunction | undefined;
      if (cls && !PRIMITIVES.has(cls)) seen.set(cls.name, cls);
    }
    queryDtos = [...seen.entries()].map(([name, cls]) => ({ name, cls }));
  });

  afterAll(async () => {
    await app?.close();
  });

  it("should find query-taking routes to check", () => {
    expect(queryArgs.length).toBeGreaterThan(0);
    expect(queryDtos.length).toBeGreaterThan(0);
  });

  it("every @Query() argument binds a validated DTO class, not a primitive", () => {
    const offenders = queryArgs
      .filter((arg) => !arg.metatype || PRIMITIVES.has(arg.metatype))
      .map((arg) => `${arg.controller}.${arg.handler}`);

    expect(offenders).toEqual([]);
  });

  it("no @Query() argument uses inline pipes", () => {
    const offenders = queryArgs
      .filter((arg) => arg.pipes.length > 0)
      .map((arg) => `${arg.controller}.${arg.handler}`);

    expect(offenders).toEqual([]);
  });

  it("no @ApiQuery re-declares a parameter the bound query DTO already documents", () => {
    // @nestjs/swagger merges an explicit @ApiQuery over the reflected property
    // key by key, so the decorator silently wins and the DTO's own `example`
    // and `enum` stop reaching the document.
    const offenders = queryArgs.flatMap((arg) => {
      const dto = arg.metatype as NewableFunction | undefined;
      if (!dto) return [];
      const documented = new Set(documentedProps(dto));
      return apiQueryNamesOfHandler(arg.controllerClass, arg.handler)
        .filter((name) => documented.has(name))
        .map((name) => `${arg.controller}.${arg.handler}: ${name}`);
    });

    expect(offenders).toEqual([]);
  });

  it("paginated query DTOs extend PaginationQueryDto", () => {
    const offenders = queryDtos
      .filter(({ cls }) => {
        const props = validatedProps(cls);
        const paginates = props.includes("page") || props.includes("limit");
        return paginates && !(cls.prototype instanceof PaginationQueryDto);
      })
      .map(({ name }) => name);

    expect(offenders).toEqual([]);
  });

  it("enum-named query properties are validated with @IsEnum against the matching constant list", () => {
    const offenders: string[] = [];

    for (const { name, cls } of queryDtos) {
      for (const prop of validatedProps(cls)) {
        const expected = ENUM_PROPS[prop];
        if (!expected) continue;

        const actual = enumValidatedAgainst(cls, prop);
        if (!actual) {
          offenders.push(`${name}.${prop}: no @IsEnum`);
          continue;
        }

        // Compared as sets: neither order nor key names are the contract.
        const same =
          actual.length === expected.length &&
          expected.every((value) => actual.includes(value));
        if (!same) {
          offenders.push(
            `${name}.${prop}: @IsEnum validates against [${[...actual].sort().join(", ")}], expected [${[...expected].sort().join(", ")}]`,
          );
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("every property named in ENUM_PROPS exists on at least one query DTO", () => {
    const seen = new Set(queryDtos.flatMap(({ cls }) => validatedProps(cls)));
    const dead = Object.keys(ENUM_PROPS).filter((prop) => !seen.has(prop));

    expect(dead).toEqual([]);
  });

  it(`every search query property takes ${MAX_SEARCH_LENGTH} characters and rejects one more`, async () => {
    const searchable = queryDtos.filter(({ cls }) =>
      validatedProps(cls).includes("search"),
    );
    const searchErrors = async (cls: NewableFunction, length: number) =>
      (
        await validate(
          plainToInstance(cls as new () => object, {
            search: "a".repeat(length),
          }),
        )
      ).filter((error) => error.property === "search");

    const offenders: string[] = [];
    for (const { name, cls } of searchable) {
      if ((await searchErrors(cls, MAX_SEARCH_LENGTH)).length > 0)
        offenders.push(`${name}: rejects ${MAX_SEARCH_LENGTH} characters`);
      if ((await searchErrors(cls, MAX_SEARCH_LENGTH + 1)).length === 0)
        offenders.push(`${name}: takes ${MAX_SEARCH_LENGTH + 1} characters`);
    }

    expect(searchable.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  it("query DTO numeric properties use @IsInt, never @IsNumber", () => {
    const offenders = queryDtos.flatMap(({ name, cls }) =>
      validationMetadata(cls)
        .filter((meta) => constraintName(meta) === "isNumber")
        .map((meta) => `${name}.${meta.propertyName}`),
    );

    expect(offenders).toEqual([]);
  });

  // Response side: a route whose decorator names one DTO while it ships
  // another passes every other check in the build. These read the committed
  // document (see COMMITTED).

  it("response DTO properties reference real nested classes, never inline object schemas", () => {
    // A nested shape must be its own class, so it gets a named schema and a
    // named frontend type. app.swagger.spec.ts rejects a bare `type: object`;
    // this rejects one with inline `properties`.
    const offenders = Object.entries(COMMITTED.schemas).flatMap(
      ([name, schema]) => collectInlineObjectProps(name, schema),
    );

    expect(offenders).toEqual([]);
  });

  it("nullable response properties say so in @ApiProperty, not via plugin inference", () => {
    // The document built here has no CLI plugin; the committed one does. A
    // property nullable there and not here relies on the plugin inferring it
    // from `| null`. The reverse direction is a stale snapshot, which the
    // `contracts` CI job reports.
    const declared = nullableProps(
      createOpenApiDocument(app).components?.schemas ?? {},
    );
    const inferredOnly = [...nullableProps(COMMITTED.schemas)]
      .filter((prop) => !declared.has(prop))
      .sort();

    expect(inferredOnly).toEqual([]);
  });

  it("every documented path carries the global /api prefix, except /metrics", () => {
    // The `contracts` job diffs the generator against its own snapshot, so it
    // cannot notice a missing prefix.
    const documented = Object.keys(COMMITTED.paths);
    expect(documented.length).toBeGreaterThan(1);

    const unprefixed = documented.filter(
      (path) => path !== METRICS_PATH && !path.startsWith("/api/"),
    );

    expect(unprefixed).toEqual([]);
    expect(documented).toContain(METRICS_PATH);
  });

  it("every 2xx on an /api route is documented as the response envelope", () => {
    // TransformInterceptor wraps every route but /metrics, so a 2xx documented
    // as a bare DTO describes a body the API does not send.
    const offenders = SUCCESS_RESPONSES.filter(
      ({ path, data }) => path !== METRICS_PATH && data === undefined,
    ).map(({ path, status }) => `${path} ${status}`);

    expect(offenders).toEqual([]);
  });

  it("only by-id endpoints declare a 404; list endpoints return an empty array", () => {
    // A list answers an unknown id with an empty array, so it never 404s,
    // even with a path param (`/api/pools/{id}/matches`).
    const listsWith404 = SUCCESS_RESPONSES.filter(
      ({ isList, has404 }) => isList && has404,
    ).map(({ path }) => path);

    expect(listsWith404).toEqual([]);

    // A single object addressed by id has no empty answer, so it must
    // declare the 404. Routes with no path param have no id to miss.
    const byIdWithout404 = SUCCESS_RESPONSES.filter(
      ({ data, isList, has404, pathParams }) =>
        data !== undefined && !isList && pathParams > 0 && !has404,
    ).map(({ path }) => path);

    expect(byIdWithout404).toEqual([]);
  });
});
