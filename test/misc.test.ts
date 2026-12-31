import {expect, mockObject} from "earl";
import {ACLRule, AtomicRule, AtomicCondition, OneColResource, Permission} from "../src/garules-common";

describe("Misc tests", () => {
    function checkSortedRules(rules: AtomicRule[]) {
        // we check *every* possible comparison
        rules.forEach((rule, index) => {
            expect(AtomicRule.compare(rule, rule)).toEqual(0);
            for (const otherRule of rules.slice(index + 1)) {
                expect(AtomicRule.compare(rule, otherRule)).toBeLessThan(0);
                expect(-AtomicRule.compare(otherRule, rule)).toBeLessThan(0);
            }
        });
    }

    it("Sorts alphabetically with '*' always placed last", () => {
        let node = {
            value: "*",
            objDeps: new Set(),
            node: ""
        } as AtomicCondition;
        const ruleA = new AtomicRule([node], Permission.of("R", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 3}));
        const ruleStarCol = new AtomicRule([node], Permission.of("R", true), new OneColResource("TableA", "*"), [node], mockObject<ACLRule>({rulePos: 2}));
        const ruleStarTable = new AtomicRule([node], Permission.of("R", true), new OneColResource("*", "*"), [node], mockObject<ACLRule>({rulePos: 1}));

        checkSortedRules([ruleA, ruleStarCol, ruleStarTable]);
    });

    it("Compares rules order in the same table", () => {
        let node = {
            value: "*",
            objDeps: new Set(),
            node: ""
        } as AtomicCondition;
        const ruleA1 = new AtomicRule([node], Permission.of("R", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 1}));
        const ruleA2 = new AtomicRule([node], Permission.of("C", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 2}));
        const ruleA3 = new AtomicRule([node], Permission.of("U", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 2}));
        const ruleA4 = new AtomicRule([node], Permission.of("D", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 2}));

        checkSortedRules([ruleA1, ruleA2, ruleA3, ruleA4]);
    });

    it("Compares rules order in the same table, different users", () => {
        let node = {
            value: "*",
            objDeps: new Set(),
            node: ""
        } as AtomicCondition;

        let users1 = [
            {value: "user.Access == EDITOR", objDeps: new Set(), node: ""},
            {value: "user.Team.Status == \"Admin\""}
        ] as AtomicCondition[];

        let users2 = [{value: "user.Access == EDITOR", objDeps: new Set(), node: ""}] as AtomicCondition[];
        let users3 = [{value: "user.Access == OWNER", objDeps: new Set(), node: ""}] as AtomicCondition[];
        let users4 = [{value: "user.Team.Status == \"Admin\"", objDeps: new Set(), node: ""}] as AtomicCondition[];
        let users5 = [] as AtomicCondition[];

        const ruleA1 = new AtomicRule(users1, Permission.of("R", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 1}));
        const ruleA2 = new AtomicRule(users2, Permission.of("R", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 1}));
        const ruleA3 = new AtomicRule(users3, Permission.of("R", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 1}));
        const ruleA4 = new AtomicRule(users4, Permission.of("C", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 1}));
        const ruleA5 = new AtomicRule(users5, Permission.of("D", true), new OneColResource("TableA", "col1"), [node], mockObject<ACLRule>({rulePos: 1}));

        checkSortedRules([ruleA1, ruleA2, ruleA3, ruleA4, ruleA5]);
    });

});
