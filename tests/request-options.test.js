// Copyright (c) 2026 Broadcom Inc. and its subsidiaries. All Rights Reserved.

const tUtils = require("./utils");
const graphman = tUtils.load("graphman");

const GATEWAY = {address: "https://localhost:8443/graphman", username: "admin", password: "password"};

function build(schemaVersion, options, query) {
    graphman.loadedConfig = {schemaVersion: schemaVersion, options: {}};
    const request = graphman.request(Object.assign({}, GATEWAY), options);
    graphman.attachBody(request, query || {query: "mutation { x }", variables: {}});
    return request;
}

describe("request-level options on schema v11.2.3 onwards", () => {
    test.each(["v11.2.3", "v11.3.0"])("%s sends options in extensions.options with a clean url", version => {
        const request = build(version, {test: true, activate: false, comment: "hello", ldapUserCount: 50});

        expect(request.path).toBe("/graphman");
        expect(request.body.extensions).toEqual({
            options: {test: true, activate: false, comment: "hello", ldapUserCount: 50}
        });
        expect(request.requestOptions).toBeUndefined();
    });

    test("the override. prefix is dropped but other dotted names are kept", () => {
        const request = build("v11.2.3", {
            overrideReplaceRoleAssignees: true,
            overrideReplaceUserGroupMemberships: false,
            overrideReplaceRoleAssignments: true,
            policyAsCodeSerializeDefaultFields: true
        });

        expect(request.body.extensions.options).toEqual({
            replaceRoleAssignees: true,
            replaceUserGroupMemberships: false,
            replaceRoleAssignments: true,
            "policyAsCode.serializeDefaultFields": true
        });
    });

    test("null and undefined options are skipped", () => {
        const request = build("v11.2.3", {test: true, comment: null, forceDelete: undefined});

        expect(request.body.extensions.options).toEqual({test: true});
    });

    test("no extensions member is added when there are no options", () => {
        const request = build("v11.2.3", {});

        expect(request.body.extensions).toBeUndefined();
    });

    test("options unknown to the client are not forwarded", () => {
        const request = build("v11.2.3", {test: true, bundleDefaultAction: "DELETE", full: true});

        expect(request.body.extensions.options).toEqual({test: true});
    });

    test("existing extensions members in the query are preserved", () => {
        const request = build("v11.2.3", {test: true}, {query: "q", variables: {}, extensions: {foo: 1, options: {bar: 2}}});

        expect(request.body.extensions).toEqual({foo: 1, options: {bar: 2, test: true}});
    });

    test.each([
        ["mutation", {mutationErrorsStrategy: "continue", deletionStrategy: "all", forceMutation: true,
            checkEntityVersion: true, checkEntityUse: true}],
        ["query", {queryErrorsStrategy: "throw", suppressQueryIntermediateErrors: false,
            includeHiddenClusterProperties: true, includeCapabilities: true, includeFQRefNames: true,
            includeLdapUsers: true, includeLdapGroups: true, ldapUserCount: 0, ldapGroupCount: 10,
            bundleMappingsLevel: 2, includeBundleReferences: true, includeDependencyGraph: true}],
        ["common", {includeNulls: true, encryptSecrets: false}]
    ])("%s options are supported", (category, options) => {
        const request = build("v11.2.3", options);

        expect(request.body.extensions.options).toEqual(options);
    });
});

describe("request-level options on schema versions before v11.2.3", () => {
    test.each(["v11.2.2", "v11.1.1"])("%s sends options as url query parameters", version => {
        const request = build(version, {test: true, activate: false, overrideReplaceRoleAssignees: true});

        expect(request.path).toBe("/graphman?test=true&activate=false&override.replaceRoleAssignees=true");
        expect(request.body.extensions).toBeUndefined();
    });

    test("new options are encoded in the url, including dotted names", () => {
        const request = build("v11.2.2", {
            mutationErrorsStrategy: "continue", policyAsCodeSerializeAsObjectAlways: true, comment: "a b&c"
        });

        expect(request.path).toBe("/graphman?comment=a%20b%26c&mutationErrorsStrategy=continue" +
            "&policyAsCode.serializeAsObjectAlways=true");
    });
});
