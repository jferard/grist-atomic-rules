import {ACLRule, OneColResource, Permissions} from "../src/grist-atomic-rules";
import {expect} from "earl";

describe("Misc tests", () => {
    it("Sorts alphabetically with '*' always placed last", () => {
        const ruleA = new ACLRule(new OneColResource("TableA", "col1"), { value: "*", objDeps: new Set() }, new Permissions({}), "", 1);
        const ruleStarCol = new ACLRule(new OneColResource("TableA", "*"), { value: "*", objDeps: new Set() }, new Permissions({}), "", 2);
        const ruleStarTable = new ACLRule(new OneColResource("*", "*"), { value: "*", objDeps: new Set() }, new Permissions({}), "", 3);

        const sorted = [ruleStarTable, ruleStarCol, ruleA].sort(ACLRule.compare);
        expect(sorted).toEqual([ruleA, ruleStarCol, ruleStarTable]);
    });

    it("Returns 0 when comparing two rules on the exact same table and column", () => {
        const res = new OneColResource("TableA", "col1");
        const rule1 = new ACLRule(res, { value: "a", objDeps: new Set() }, new Permissions({}), "", 1);
        const rule2 = new ACLRule(res, { value: "b", objDeps: new Set() }, new Permissions({}), "", 2);

        expect(ACLRule.compare(rule1, rule2)).toEqual(0);
    });
});
