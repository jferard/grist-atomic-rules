import {expect} from "earl";
import {ACLRule, AtomicRule, Leaf, OneColResource, Permission, RawNode, Resource} from "../src/garules-common";
import {createRulesLinter, RulesLinter} from "../src/garules-lint";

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

        createRulesLinter().lintRulesInPlace([rule]);
        expect(rule.linterCodes).toEqual(new Set(["ACL001"]));
    });

    it("covers RulesLinter duplicate and opposite rules", () => {
        const linter = createRulesLinter()
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };
        const leafRec = { value: "rec.A == 1", objDeps: new Set(["rec"]), node: "b" };

        const r1 = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], "m", 1);
        const r2 = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], "m", 2);
        const r3 = new AtomicRule([leafUser], Permission.of("R", false), new OneColResource("T1", "C1"), [leafRec], "m", 3);
        const rWildCol = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "*"), [leafRec], "m", 4);
        const rWildTable = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("*", "*"), [leafRec], "m", 5);
        const rAllUsers = new AtomicRule([], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], "m", 6);

        linter.lintAtomicRulesInPlace([r1, r2, r3, rWildCol, rWildTable, rAllUsers]);

        expect(r1.linterCodes).toBeEmpty();
        expect(r2.linterCodes).toEqual(new Set(["ACL206"])); // identical to r1
        expect(r3.linterCodes).toEqual(new Set(["ACL207"])); // opposite to r1
        expect(rWildCol.linterCodes).toEqual(new Set(["ACL205"])); // table * (wildTable)
        expect(rWildTable.linterCodes).toBeEmpty();
        expect(rAllUsers.linterCodes).toEqual(new Set(["ACL201"])); // permission allowed to *
    });

    it("covers RulesLinter duplicate and opposite rules", () => {
        const linter = createRulesLinter();
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };
        const leafRec = { value: "rec.A == 1", objDeps: new Set(["rec"]), node: "b" };

        const r1 = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], "m", 1);
        const rWildCol = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "*"), [leafRec], "m", 4);
        const rWildTable = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("*", "*"), [leafRec], "m", 5);
        const rAllUsers = new AtomicRule([], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], "m", 6);

        linter.lintAtomicRulesInPlace([r1, rWildCol, rWildTable, rAllUsers]);

        expect(r1.linterCodes).toEqual(new Set(["ACL204"])); // col * (wildCol)
        expect(rWildCol.linterCodes).toEqual(new Set(["ACL205"])); // table * (wildTable)
        expect(rWildTable.linterCodes).toBeEmpty();
        expect(rAllUsers.linterCodes).toEqual(new Set(["ACL201"])); // permission allowed to *
    });
});
