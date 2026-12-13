/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {
    parseACLPermissionsText,
    RawACLRule,
    RawACLRuleProcessor,
    Resource
} from "../src/grist-atomic-rules";
import {PERMISSIONS} from "./fixture/permissions_constants";
import {assertNonNull} from "./tests_helper";
import {Permission} from "../src/garules-common";

describe("RawACLRuleProcessor", () => {
    const resources = new Map<number, Resource>([
        [1, new Resource("Users", ["name", "email"])],
        [2, new Resource("*SPECIAL", ["*"])]
    ]);

    it("Ignores *SPECIAL table", () => {
        const specialRule: RawACLRule = { resource: 2, aclFormulaParsed: "", permissionsText: "+R", memo: "", rulePos: 1 };

        const processor = RawACLRuleProcessor.create(resources);
        expect(processor.processRawRule(specialRule)).toEqual(null);
    });

    it("Throws if resource id is missing", () => {
        const missingRule: RawACLRule = { resource: 99, aclFormulaParsed: "", permissionsText: "+R", memo: "", rulePos: 1 };

        const processor = RawACLRuleProcessor.create(resources);
        expect(() => processor.processRawRule(missingRule)).toThrow("Resource 99 not found");
    });

    it("Throws on invalid permission characters", () => {
        expect(() => parseACLPermissionsText("+X")).toThrow("Invalid permission character: X");
    });

    it("Checks Permission equals", async function () {
        let p1 = Permission.of("C", true);
        let p2 = Permission.of("C", true);
        expect(p1).toEqual(p2);
    });

    it("Builds an archive importer", async function () {
        const permissions = parseACLPermissionsText("+CR-D");
        expect(permissions).toEqual(new Set<Permission>([
            Permission.of("C", true),
            Permission.of("R", true),
            Permission.of("D", false)
        ]));
    });

    it("Parses a null permission", async function () {
        const permissions = parseACLPermissionsText(null);
        expect(permissions).toBeEmpty();
    });

    it("Splits a multicolumn rule", () => {
        const rawACLRule: RawACLRule = {
            resource: 1,
            aclFormulaParsed: PERMISSIONS,
            permissionsText: "+CD-U",
            memo: "memo",
            rulePos: 1.0
        };

        const resource = new Resource("foo", ["bar", "baz"]);
        const resourceById = new Map<number, Resource>([[1, resource]]);
        const processor = RawACLRuleProcessor.create(resourceById);

        const result = processor.processRawRule(rawACLRule);
        assertNonNull(result);
        expect(result.resource.tableId).toEqual("foo");
        expect(["bar", "baz"]).toEqual(result.resource.colIds);
        expect(result.memo).toEqual("memo");
        expect(result.pos).toEqual(1.0);
    });
});
