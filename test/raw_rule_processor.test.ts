/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {RawACLRuleProcessor} from "../src/grist-atomic-rules";

describe("ArchiveImporterFactory", function () {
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
});