// Copyright (c) 2026 Broadcom Inc. and its subsidiaries. All Rights Reserved.

const PACKAGE = require("../package.json");
const SCHEMA_VERSION = "v11.2.3";
const SCHEMA_VERSIONS = ["v11.2.3", "v11.2.2", "v11.2.1", "v11.2.0", "v11.1.5", "v11.1.4", "v11.1.3", "v11.1.2", "v11.1.1"];
const ORDERED_SCHEMA_VERSIONS = ["v11.1.1", "v11.1.2", "v11.1.3", "v11.1.4", "v11.1.5", "v11.2.0", "v11.2.1", "v11.2.2", "v11.2.3"];

const SUPPORTED_OPERATIONS = [
    "version", "describe",
    "export", "import",
    "explode", "implode",
    "combine", "slice", "diff", "renew", "revise",
    "mappings", "schema", "validate",
    "config"
];

const SUPPORTED_EXTENSIONS = ["pre-request", "post-export", "pre-import", "post-revise", "post-renew", "multiline-text-diff", "policy-code-validator", "https-proxy"];
const SCHEMA_FEATURE_LIST = {
    "v11.2.3": ["mappings", "mappings-source", "policy-as-code"],
    "v11.2.2": ["mappings", "mappings-source", "policy-as-code"],
    "v11.2.1": ["mappings", "mappings-source", "policy-as-code"],
    "v11.2.0": ["mappings", "mappings-source", "policy-as-code"],
    "v11.1.5": ["mappings", "mappings-source", "policy-as-code"],
    "v11.1.4": ["mappings", "mappings-source", "policy-as-code"],
    "v11.1.3": ["mappings", "mappings-source", "policy-as-code"],
    "v11.1.2": ["mappings", "mappings-source", "policy-as-code"],
    "v11.1.00": ["mappings", "mappings-source", "policy-as-code"],
    "v11.1.1": ["mappings", "mappings-source", "policy-as-code"],
    "v11.0.00-CR03": ["mappings", "mappings-source"]
}

// bundleDefaultAction is intentionally excluded: the client uses it for bundle processing (including a client-only
// DELETE value), so it is not forwarded as a request-level option.
const SUPPORTED_REQUEST_LEVEL_OPTIONS = [
    // mutation options
    "test", "activate", "comment",
    "forceAdminPasswordReset", "forceDelete", "replaceAllMatchingCertChain",
    "migratePolicyRevisions", "override.replaceRoleAssignees", "override.replaceUserGroupMemberships",
    "deleteEmptyParentFolders",
    "mutationErrorsStrategy", "deletionStrategy", "forceMutation", "checkEntityVersion", "checkEntityUse",
    "override.replaceRoleAssignments",
    // query options
    "queryErrorsStrategy", "suppressQueryIntermediateErrors", "includeHiddenClusterProperties",
    "includeCapabilities", "includeFQRefNames", "includeLdapUsers", "includeLdapGroups",
    "ldapUserCount", "ldapGroupCount",
    "policyAsCode.serializeDefaultFields", "policyAsCode.serializeAsObjectAlways",
    "bundleMappingsLevel", "includeBundleReferences", "includeDependencyGraph",
    // common options
    "includeNulls", "encryptSecrets"
];

const utils = require("./graphman-utils");

// features that are available from the given schema version onwards
const SCHEMA_FEATURE_SINCE = {
    "standard-mutations": utils.STANDARD_MUTATIONS_SINCE,
    "revisions-selector": utils.REVISIONS_SELECTOR_SINCE,
    "request-options-extension": utils.REQUEST_OPTIONS_EXTENSION_SINCE
}
const hutils = require("./http-utils");
const gqlschema = require("./graphql-schema");

const http = require("http");
const https = require("https");

/**
 * Responsible to
 * - load configuration and metadata
 * - posts the query/mutation requests to the gateway's graphman service.
 */
module.exports = {
    loadedConfig: null,
    metadata: null,

    init: function (home, params) {
        utils.wrapperHome(home);

        const config = loadConfig(utils.wrapperHome() + "/graphman.configuration");

        // override configured options using params if specified
        config.options = makeOptions(config.options || {});
        Object.assign(config.options, params.options);

        // set the client log level and sink
        utils.logAt(config.options.log);
        utils.logTo(config.options.logSink);

        config.credentials = makeCredentials(config.credentials || {});
        config.proxies = makeProxies(config.proxies || {});
        config.gateways = makeGateways(config.gateways || {});


        // override configured gateway details using params if specified
        if (params.gateways) Object.keys(params.gateways).forEach(key => {
            const gateway = params.gateways[key];
            config.gateways[key] = config.gateways[key] || {};
            Object.assign(config.gateways[key], gateway);
        });

        // override configured credentials details using params if specified
        if (params.credentials) Object.keys(params.credentials).forEach(key =>{
            const credential = params.credentials[key];
            config.credentials[key] = config.credentials[key] || {};
            Object.assign(config.credentials[key], credential);
        });

        config.version = "v" + PACKAGE.version;
        config.defaultSchemaVersion = SCHEMA_VERSION;
        config.supportedSchemaVersions = SCHEMA_VERSIONS;
        config.orderedSchemaVersions = ORDERED_SCHEMA_VERSIONS;
        config.supportedExtensions = SUPPORTED_EXTENSIONS;
        config.schemaVersion = String(params.options.schema || config.options.schema || SCHEMA_VERSION);
        config.schemaVersions = gqlschema.availableSchemas();

        this.metadata = gqlschema.build(config.version, config.schemaVersion, false);
        this.loadedConfig = config;
    },

    defaultConfiguration: function () {
        return {
            credentials: makeCredentials({}),
            proxies: makeProxies({}),
            gateways: makeGateways({}),
            options: makeOptions({})
        }
    },

    configuration: function () {
        return this.loadedConfig;
    },

    gatewayConfiguration: function (name) {
        const obj = name ? Object.assign({name: name}, this.configuration().gateways[name]) : null;
        if (obj && obj.credential) {
            obj["credentialRef"] = this.configuration().credentials[obj.credential];
        }

        return obj;
    },

    proxyConfiguration: function (name) {
        const config = this.configuration();
        const obj = name ? Object.assign({name: name}, config.proxies[name]) : null;
        if (!obj) {
            return null;
        }

        if (obj.credential) {
            obj["credentialRef"] = config.credentials[obj.credential];
        }

        return obj;
    },

    schemaMetadata: function () {
        return this.metadata;
    },

    queryFieldInfo: function (name) {
        const queryInfo = this.metadata.types["Query"];
        return queryInfo.fields.find(x => x.name === name);
    },

    queryFieldNamesByPattern: function (pattern) {
        const queryInfo = this.metadata.types["Query"];
        const regex = "^" + pattern.replaceAll("*", ".*") + "$";
        return queryInfo.fields.filter(x => x.name.match(regex)).map(x => x.name);
    },

    queryNamesByPattern: function (pattern) {
        const regex = "^" + pattern.replaceAll("*", ".*") + "$";
        const result = [];

        utils.customQueryNames(this.configuration().schemaVersion).forEach(queryName => {
            if (queryName.match(regex) && !result.includes(queryName)) {
                result.push(queryName);
            }
        });

        this.queryFieldNamesByPattern(pattern).forEach(item => {
            if (!result.includes(item)) {
                result.push(item);
            }
        });

        this.mutationFieldNamesByPattern(pattern).forEach(item => {
            if (!result.includes(item)) {
                result.push(item);
            }
        });

        return result;
    },

    mutationFieldInfo: function (name) {
        const mutationInfo = this.metadata.types["Mutation"];
        return mutationInfo ? mutationInfo.fields.find(x => x.name === name) : undefined;
    },

    mutationFieldNamesByPattern: function (pattern) {
        if (!this.supportsFeature("standard-mutations")) return [];

        const mutationInfo = this.metadata.types["Mutation"];
        const regex = "^" + pattern.replaceAll("*", ".*") + "$";
        // only the standard plural-based mutations (setXxx/updateXxx/deleteXxx) can be described/generated
        const pluralNames = Object.keys(this.schemaMetadata().bundleTypes).map(x => x.toLowerCase());
        const isStandard = field => (field.args || []).some(arg => arg.name === "input") &&
            ["set", "update", "delete"].some(verb => field.name.startsWith(verb) &&
                pluralNames.includes(field.name.substring(verb.length).toLowerCase()));
        return mutationInfo.fields.filter(x => x.name.match(regex) && isStandard(x)).map(x => x.name);
    },

    typeInfoByTypeName: function (name) {
        return this.metadata.types[name];
    },

    typeInfoByPluralName: function (name) {
        return this.metadata.bundleTypes[name];
    },

    isPrimitiveField: function (fieldInfo) {
        return !this.metadata.types[fieldInfo.dataType];
    },

    refreshSchemaMetadata: function () {
        this.metadata = gqlschema.build(this.loadedConfig.version, this.loadedConfig.schemaVersion, true);
    },

    isSchemaVersionAtLeast: function (schemaVersion, minimumVersion) {
        return utils.isSchemaVersionAtLeast(schemaVersion, minimumVersion);
    },

    supportsFeature: function (featureName) {
        if (SCHEMA_FEATURE_SINCE[featureName]) {
            return utils.isSchemaVersionAtLeast(this.loadedConfig.schemaVersion, SCHEMA_FEATURE_SINCE[featureName]);
        }

        const list = SCHEMA_FEATURE_LIST[this.loadedConfig.schemaVersion]||[];
        return list.includes(featureName);
    },

    supportedOperations: function () {
        return SUPPORTED_OPERATIONS;
    },

    githubLink: function () {
        return PACKAGE.repository;
    },

    /**
     * Prepares the graphman request
     * @param gateway target gateway
     * @param options query parameters
     * @return http request object
     */
    request: function (gateway, options) {
        const url = new URL(gateway.address);
        const headers = {
            'content-type': 'application/json; charset=utf-8'
        };

        if (gateway.passphrase) {
            headers['x-l7-passphrase'] = utils.base64StringEncode(utils.decodeSecret(gateway.passphrase));
        }

        if (gateway.rejectUnauthorized === undefined) {
            gateway.rejectUnauthorized = true;
        }

        const req = {
            host: url.hostname,
            port: url.port || 443,
            path: url.pathname || '/graphman',
            protocol: url.protocol,
            method: 'POST',
            rejectUnauthorized: gateway.rejectUnauthorized.toString() === 'true',
            headers: headers,
            body: {}
        };

        // from v11.2.3 onwards the options travel in the request body (extensions.options), see attachBody
        const useExtensions = this.supportsFeature("request-options-extension");
        const requestOptions = {};
        let queryString = "";
        for (const rkey of SUPPORTED_REQUEST_LEVEL_OPTIONS) {
            const tokens = rkey.split('.');
            const key = tokens.length <= 1 ? rkey : tokens[0] + tokens.slice(1).map(item => pascalCasing(item)).join();
            if (options.hasOwnProperty(key) && options[key] !== null && options[key] !== undefined) {
                if (useExtensions) {
                    // server option name has no "override." prefix; other dotted names (policyAsCode.*) are kept
                    requestOptions[tokens[0] === "override" ? tokens.slice(1).join('.') : rkey] = options[key];
                } else {
                    queryString += "&" + rkey + "=" + encodeURIComponent(options[key]);
                }
            }
        }

        if (Object.keys(requestOptions).length > 0) {
            req.requestOptions = requestOptions;
        }

        if (queryString.length > 0) {
            req.path = req.path + "?" + queryString.substring(1);
        }

        if (gateway.credential) {
            attachCredential(req, gateway.credentialRef, gateway.credential);
        } else {
            attachCredential(req, gateway, "<local>");
        }

        if (gateway.proxy) {
            req.proxy = this.proxyConfiguration(gateway.proxy);
        }

        const globalOptions = this.loadedConfig && this.loadedConfig.options ? this.loadedConfig.options : {};
        if (globalOptions.caFilename) {
            // Trusted CA certificate(s) for server verification (PEM; file may contain multiple certs).
            req.ca = utils.readFileBinary(utils.path(utils.wrapperHome(), globalOptions.caFilename));
        }

        req.minVersion = req.maxVersion = gateway.tlsProtocol || "TLSv1.2";
        return req;
    },

    /**
     * Sets the graphql payload as the request body, adding the request-level options
     * under extensions.options when the schema version supports it.
     * @param request http request object prepared by request()
     * @param query graphql payload {query, variables}
     */
    attachBody: function (request, query) {
        const requestOptions = request.requestOptions;
        delete request.requestOptions;
        request.body = query;
        if (requestOptions && Object.keys(requestOptions).length > 0) {
            const extensions = Object.assign({}, query.extensions);
            extensions.options = Object.assign({}, extensions.options, requestOptions);
            query.extensions = extensions;
        }
    },

    /**
     * Makes the http request to the gateway's graphman service
     * @param options
     * @param opContext operation context
     * @param callback
     */
    invoke: function (options, opContext, callback) {

        if (options.proxy) {
            options.agent = utils.extension("http-proxy").apply(options.proxy, opContext);
            options.proxy = null;
        }

        options = utils.extension("pre-request").apply(options, opContext);
        const isHttps = !options.protocol || options.protocol === 'https' || options.protocol === 'https:';

        const req = (isHttps ? https : http).request(options, function(response) {
            let respInfo = {initialized: false, chunks: []};

            response.on('data', function (chunk) {
                if (!respInfo.initialized) {
                    utils.debug("graphman http response headers", response.headers);
                    respInfo = Object.assign(respInfo, hutils.parseHeader('contentType', response.headers['content-type']));
                    respInfo.isMultipart = respInfo.contentType.startsWith("multipart/");
                    respInfo.initialized = true;
                    if (respInfo.isMultipart) utils.info("http multipart response is detected, boundary=" + respInfo.boundary);
                }

                respInfo.chunks.push(chunk);
            });

            response.on('end', function () {
                let data = Buffer.concat(respInfo.chunks);
                let jsonData, parts = null;

                try {
                    if (!respInfo.initialized) {
                        utils.info("empty graphman http response, status=" + response.statusCode);
                        jsonData = {errors: "no valid response from graphman"};
                    } else if (respInfo.contentType.startsWith('application/json')) {
                        jsonData = JSON.parse(data.toString('utf-8'));
                        utils.debug("graphman http response", jsonData);
                    } else if (respInfo.contentType.startsWith('multipart/')) {
                        utils.debug("graphman http multipart response");
                        parts = hutils.readParts(data, respInfo.boundary);
                        jsonData = JSON.parse(parts[0].data);
                    } else {
                        utils.info("unexpected graphman http response");
                        utils.info(data.toString('utf-8'));
                        jsonData = {errors: "no valid response from graphman"};
                    }
                } catch (err) {
                    process.exitCode = 1;
                    utils.error(`unable to process the graphman response: ${err.message}`);
                    utils.logAdditionalErrorDetails(err);
                    return;
                }

                callback(jsonData, parts, opContext);
            });
        });

        req.on('error', (err) => {
            process.exitCode = 1;
            utils.error(`error encountered while processing the graphman request: ${err.message}`);
            utils.logAdditionalErrorDetails(err);
        });

        utils.debug("graphman http request", maskedHttpRequest(options));

        if (isMultipart(options)) {
            hutils.writeParts(req, getPartsFromRawRequest(options));
        } else {
            req.write(JSON.stringify(options.body));
        }

        req.end();
    }
}

function attachCredential(req, credRef, credName) {
    if (!credRef) {
        throw utils.newError(`gateway credentials (${credName}) are missing`);
    }

    if (credRef.keyFilename && credRef.certFilename) {
        // This expects the certificate.pem and certificate.key file(s) to be in the graphman-client directory.
        req.key = utils.readFileBinary(utils.path(utils.wrapperHome(), credRef.keyFilename));
        req.cert = utils.readFileBinary(utils.path(utils.wrapperHome(), credRef.certFilename));
        if (credRef.keyPassphrase) {
            req.passphrase = utils.decodeSecret(credRef.keyPassphrase);
        }
    } else if (credRef.username && credRef.password) {
        req.auth = credRef.username + ":" + utils.decodeSecret(credRef.password);
    } else {
        throw utils.newError("gateway credentials are missing, provide either username/password based credentials or client-cert based credentials");
    }
}

function maskedHttpRequest(options) {
    if (options.auth) options.auth = "***";
    if (options.passphrase) options.passphrase = "***";
    if (options.headers['x-l7-passphrase']) options.headers['x-l7-passphrase'] = "***";
    if (options.headers['l7-passphrase']) options.headers['l7-passphrase'] = "***";
    if (options.headers.encpass) options.headers.encpass = "***";
    if (options.key) options.key = "***";
    if (options.cert) options.cert = "***";
    if (options.ca) options.ca = "***";

    return options;
}

function isMultipart(options) {
    return Array.isArray(options.parts);
}

function getPartsFromRawRequest(options) {
    const mainPart = options.parts[0];

    //first part should contain main request data
    if (!mainPart.data) {
        mainPart.name = "operations";
        mainPart.contentType = "application/json; charset=utf-8";
        mainPart.data = JSON.stringify(options.body);
    }

    return options.parts;
}

function loadConfig(configFile) {
    try {
        return utils.existsFile(configFile) ? JSON.parse(utils.readFile(configFile)) : {};
    } catch (e) {
        utils.warn(`error loading graphman.configuration, cause=${e.message}`);
        throw utils.newError("failed to load configuration");
    }
}

function makeOptions(options) {
    return Object.assign({
        "log": "info",
        "logSink": "stdout",
        "schema": SCHEMA_VERSION,
        "policyCodeFormat": "xml",
        "keyFormat": "p12",
        "caFilename": null,
        "extensions": ["pre-request", "post-export", "pre-import", "post-revise", "post-renew", "http-proxy"]
    }, options);
}

function makeCredentials(credentials) {
    if (!Object.keys(credentials).length) {
        credentials["default"] = {
            "username": "admin",
            "password": "",
            "keyFilename": null,
            "certFilename": null,
            "keyPassphrase": null
        }
    }

    return credentials;
}

function makeProxies(proxies) {
    //populate default proxy if no proxy profiles are defined
    if (!Object.keys(proxies).length) {
        proxies['default'] = {
            "agentType": "http",
            "host": "localhost",
            "port": 3128,
            "credential": null,
            "options" : {
                "timeout": 30000,
                "keepAlive": true,
                "maxSockets": 10,
                "rejectUnauthorized": false
            }
        };
    }

    // define entry for default proxy for error reporting
    if (!proxies['default']) {
        proxies['default'] = {};
    }
    // No hard default; just ensure each proxy knows its name if useful
    Object.entries(proxies).forEach(([key, item]) => item['name'] = key);
    return proxies;
}

function makeGateways(gateways) {
    // populate default gateway if no gateway profiles are defined
    if (!Object.keys(gateways).length) {
        gateways['default'] = {
            "address": "https://localhost:8443/graphman",
            "credential": "default",
            "rejectUnauthorized": true,
            "passphrase": null,
            "allowMutations": false
        };
    }

    // define entry for default gateway for error reporting
    if (!gateways['default']) {
        gateways['default'] = {};
    }

    Object.entries(gateways).forEach(([key, item]) => item['name'] = key);
    return gateways;
}

function pascalCasing(text) {
    if (text.length > 0) {
        text = text.charAt(0).toUpperCase() + (text.length > 1 ? text.substring(1) : "");
    }

    return text;
}