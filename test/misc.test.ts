import {expect} from "earl";
import {OneColResource, Permission, AtomicRule, RawNode, Leaf} from "../src/garules-common";

describe("Misc tests", () => {
    it("Sorts alphabetically with '*' always placed last", () => {
        let node = {
            value: "*",
            objDeps: new Set(),
            node: ""
        } as Leaf;
        const ruleA = new AtomicRule([node], Permission.of("R", true), new OneColResource("TableA", "col1"), [node], "", 1);
        const ruleStarCol = new AtomicRule([node], Permission.of("R", true), new OneColResource("TableA", "*"), [node], "", 2);
        const ruleStarTable = new AtomicRule([node], Permission.of("R", true), new OneColResource("*", "*"), [node], "", 3);

        const sorted = [ruleStarTable, ruleStarCol, ruleA].sort(AtomicRule.compare);
        expect(sorted).toEqual([ruleA, ruleStarCol, ruleStarTable]);
    });

    it("Returns 0 when comparing two rules on the exact same table and column", () => {
        const res = new OneColResource("TableA", "col1");
        let nodeA = {
            value: "a",
            objDeps: new Set(),
            node: new RawNode("Name", ["a"])
        } as Leaf;
        let nodeB = {
            value: "a",
            objDeps: new Set(),
            node: new RawNode("Name", ["b"])
        } as Leaf;
        const rule1 = new AtomicRule([nodeA], Permission.of("R", true), res, [nodeA], "", 1);
        const rule2 = new AtomicRule([nodeB], Permission.of("R", true), res, [nodeB], "", 2);

        expect(AtomicRule.compare(rule1, rule2)).toEqual(0);
    });
});
