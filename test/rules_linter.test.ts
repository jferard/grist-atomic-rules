import {ACLRule, Resource, RulesLinter} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {Leaf, Permission, RawNode} from "../src/garules-common";

describe("RulesLinter", () => {
    it("Lints a rule", () => {
        let leaf = {value: "1", objDeps: new Set(), node: new RawNode("Const", [1])} as Leaf;
        const rule = new ACLRule(
            new Resource("table", ["col1", "col2"]),
            leaf,
            new Set([Permission.of("C", true), Permission.of("D", false)]),
            "",
            1,
        );

        new RulesLinter().lintRuleInPlace(rule);
        expect(rule.linterCodes).toEqual(["ACL001"]);
    });
});
