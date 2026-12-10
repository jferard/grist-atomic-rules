/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {RawACLRule, RawACLRuleProcessor, Resource} from "../src/grist-atomic-rules";
import {PERMISSIONS} from "./fixture/permissions_constants";

describe("RawACLRuleProcessor", () => {
    const resources = new Map<number, Resource>([
        [1, new Resource("Users", ["name", "email"])],
        [2, new Resource("*SPECIAL", ["*"])]
    ]);

    it("Throws if resource id is missing", () => {
        const specialRule: RawACLRule = { resource: 2, aclFormulaParsed: "", permissionsText: "+R", memo: "", rulePos: 1 };
        const missingRule: RawACLRule = { resource: 99, aclFormulaParsed: "", permissionsText: "+R", memo: "", rulePos: 1 };

        const processor = RawACLRuleProcessor.create(resources);
        expect(processor.processRawRule(specialRule)).toEqual([]);
        expect(() => processor.processRawRule(missingRule)).toThrow("Resource 99 not found");
    });

    it("Throws on invalid permission characters", () => {
        const processor = RawACLRuleProcessor.create(resources);
        expect(() => processor.parseACLText("+X")).toThrow("Invalid permission character: X");
    });

    it("Builds an archive importer", async function () {
        const processor = RawACLRuleProcessor.create(new Map());
        const permissions = processor.parseACLText("+CR-D");
        expect(permissions.asList()).toEqual(["+R", "+C", "-D"]);
    });

    it("Parses a null permission", async function () {
        const processor = RawACLRuleProcessor.create(new Map());
        const permissions = processor.parseACLText(null);
        expect(permissions.asList()).toEqual([]);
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
        expect(result.length).toEqual(4);
        for (const r of result) {
            expect(r.resource.tableId).toEqual("foo");
            expect(["bar", "baz"]).toInclude(r.resource.colId);
            expect(r.memo).toEqual("memo");
            expect(r.pos).toEqual(1.0);
        }
    });
});
