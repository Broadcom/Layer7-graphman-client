// Copyright (c) 2026 Broadcom Inc. and its subsidiaries. All Rights Reserved.

const tUtils = require("./utils");
const butils = tUtils.load("graphman-bundle");
const summary = tUtils.load("graphman-summary");
const utils = tUtils.load("graphman-utils");

const opts = () => ({mappings: utils.mappings({})});

describe("the non-entity fields of a custom query are retained in the export result", () => {
    let warn;
    beforeEach(() => { warn = jest.spyOn(utils, "warn").mockImplementation(() => {}); });
    afterEach(() => warn.mockRestore());

    const response = () => ({
        nodeInfo: {nodeId: "n1", productVersion: {major: 11}},
        folders: [{name: "b", folderPath: "/b"}, {name: "a", folderPath: "/a"}]
    });

    test("sanitize keeps the non-entity field untouched and still handles the entities", () => {
        const result = butils.sanitize(response(), butils.EXPORT_USE, opts());

        expect(result.nodeInfo).toEqual({nodeId: "n1", productVersion: {major: 11}});
        expect(result.folders).toHaveLength(2);
        expect(warn).not.toHaveBeenCalled();
    });

    test("sort keeps object and scalar fields, sorts the entities and keeps properties last", () => {
        const sorted = butils.sort(Object.assign(butils.sanitize(response(), butils.EXPORT_USE, opts()), {build: "x"}));

        expect(Object.keys(sorted)).toEqual(["build", "folders", "nodeInfo", "properties"]);
        expect(sorted.folders.map(f => f.name)).toEqual(["a", "b"]);
        expect(sorted.nodeInfo.nodeId).toBe("n1");
        expect(warn).not.toHaveBeenCalled();
    });

    test("a response with only non-entity fields is retained with the properties", () => {
        const sorted = butils.sort(butils.removeDuplicates(butils.sanitize({nodeInfo: {nodeId: "n1"}}, butils.EXPORT_USE, opts())));

        expect(sorted.nodeInfo).toEqual({nodeId: "n1"});
        expect(sorted.properties).toBeDefined();
    });

    test("filter and summary ignore the non-entity fields silently", () => {
        const bundle = butils.sanitize(response(), butils.EXPORT_USE, opts());
        butils.filter(bundle, {folders: {name: "a"}});
        const result = summary.build("export", bundle, 0, 1);

        expect(bundle.folders.map(f => f.name)).toEqual(["a"]);
        expect(bundle.nodeInfo.nodeId).toBe("n1");
        expect(result.sections.nodeInfo).toBeUndefined();
        expect(result.totalEntities).toBe(result.sections.folders);
        expect(warn).not.toHaveBeenCalled();
    });
});
