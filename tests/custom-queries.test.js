// Copyright (c) 2026 Broadcom Inc. and its subsidiaries. All Rights Reserved.

const fs = require("fs");
const path = require("path");
const tUtils = require("./utils");
const gql = tUtils.load("graphql-query");
const graphman = tUtils.load("graphman");
const utils = tUtils.load("graphman-utils");

// the custom queries are defined by the .gql files, the .json files are optional companions
const queriesDir = utils.queriesDir(utils.wrapperHome());
const created = [];

function define(name, content) {
    const file = path.join(queriesDir, name);
    fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
    created.push(file);
}

const SIMPLE = "query zzCustomOnly {\n    nodeInfo {\n        nodeId\n    }\n}\n";
const WITH_ARG = "query zzCustomArg($name: String = \"x\") {\n    policyByName (name: $name) {\n        name\n    }\n}\n";

beforeAll(() => {
    define("zz-gql-only.gql", SIMPLE);
    define("zz-both.gql", WITH_ARG);
    define("zz-both.json", {query: "{{zz-both.gql}}", variables: {name: "fromJson"}});
    define("zz-alias.gql", SIMPLE);
    define("zz-alias-def.json", {query: "{{zz-alias.gql}}", variables: {}});
});

afterAll(() => created.forEach(file => fs.rmSync(file, {force: true})));

describe("a .gql file alone defines a custom query", () => {
    test("it is generated without a .json", () => {
        const query = gql.generate("zz-gql-only", {}, {});

        expect(query.query).toContain("nodeInfo");
        expect(query.variables).toEqual({});
    });

    test("it is detected as a custom query", () => {
        expect(utils.isCustomQuery("zz-gql-only", tUtils.config().schemaVersion)).toBe(true);
        expect(utils.isCustomQuery("zz-unknown", tUtils.config().schemaVersion)).toBe(false);
    });

    test("it is listed and matched by wildcard patterns", () => {
        expect(utils.customQueryNames(tUtils.config().schemaVersion)).toEqual(expect.arrayContaining(["zz-gql-only", "zz-both", "zz-alias-def"]));
        expect(graphman.queryNamesByPattern("zz-gql*")).toContain("zz-gql-only");
    });

    test("it cannot be used in a composite query", () => {
        expect(() => gql.generateComposite(["zz-gql-only", "services"], {}, {}, {}, "query")).toThrow(/'zz-gql-only' is a predefined/);
    });
});

describe("the optional .json", () => {
    test("wins over the .gql and supplies the default variables", () => {
        const query = gql.generate("zz-both", {}, {});

        expect(query.variables.name).toBe("fromJson");
    });

    test("may point to a differently named .gql", () => {
        expect(gql.generate("zz-alias-def", {}, {}).query).toContain("nodeInfo");
    });
});

describe("the predefined queries are unaffected", () => {
    test("json backed queries resolve as before", () => {
        expect(gql.generate("folder", {}, {}).variables.folderPath).toBe("?");
    });

    test("a version specific .gql without a .json is generated", () => {
        if (!fs.existsSync(path.join(utils.queriesDir(), tUtils.config().schemaVersion, "node-info.gql"))) return;
        expect(gql.generate("node-info", {}, {}).query).toContain("nodeInfo");
    });
});
