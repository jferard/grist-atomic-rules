import {AtomicRule, OneColResource, Permission, RawNode} from "../src/grist-atomic-rules";
import {expect} from "earl";

describe("Misc tests", () => {
    it("Sorts alphabetically with '*' always placed last", () => {
        const ruleA = new AtomicRule(new OneColResource("TableA", "col1"), {
            value: "*",
            objDeps: new Set(),
            node: ""
        }, Permission.of("R", true), "", 1);
        const ruleStarCol = new AtomicRule(new OneColResource("TableA", "*"), {
            value: "*",
            objDeps: new Set(),
            node: ""
        }, Permission.of("R", true), "", 2);
        const ruleStarTable = new AtomicRule(new OneColResource("*", "*"), {
            value: "*",
            objDeps: new Set(),
            node: ""
        }, Permission.of("R", true), "", 3);

        const sorted = [ruleStarTable, ruleStarCol, ruleA].sort(AtomicRule.compare);
        expect(sorted).toEqual([ruleA, ruleStarCol, ruleStarTable]);
    });

    it("Returns 0 when comparing two rules on the exact same table and column", () => {
        const res = new OneColResource("TableA", "col1");
        const rule1 = new AtomicRule(res, {
            value: "a",
            objDeps: new Set(),
            node: new RawNode("Name", ["a"])
        }, Permission.of("R", true), "", 1);
        const rule2 = new AtomicRule(res, {
            value: "b",
            objDeps: new Set(),
            node: new RawNode("Name", ["b"])
        }, Permission.of("R", true), "", 2);

        expect(AtomicRule.compare(rule1, rule2)).toEqual(0);
    });
});
