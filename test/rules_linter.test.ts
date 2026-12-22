import {expect, mockObject} from "earl";
import {ACLRule, AtomicRule, Leaf, OneColResource, Permission, RawNode, Resource} from "../src/garules-common";
import {BOOL_TYPE, createRulesLinter, NUMERIC_TYPE, RulesLinter, TEXT_TYPE} from "../src/garules-lint";

describe("RulesLinter", () => {
    const aLeafRec = {
        value: "rec.A == 1",
        objDeps: new Set(["rec"]),
        node: RawNode.of("Eq", [
            RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "A"]),
            RawNode.of("Const", [1]),
        ])
    };
    const aColTypeByColIdByTableId = new Map([
        ["T1", new Map([
            ["A", NUMERIC_TYPE]
        ])]
    ]);

    it("Lints a rule", () => {
        let leaf = {value: "1", objDeps: new Set(), node: RawNode.of("Const", [1])} as Leaf;
        const rule = new ACLRule(new Resource("table", ["col1", "col2"]), leaf, new Set([Permission.of("C", true), Permission.of("D", false)]), "", 1, "1");

        createRulesLinter(new Map()).lintRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["ACL001"]);
    });

    it("covers RulesLinter duplicate and opposite rules", () => {
        const linter = createRulesLinter(aColTypeByColIdByTableId);
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };

        const r1 = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const r2 = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const r3 = new AtomicRule([leafUser], Permission.of("R", false), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const rWildCol = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("T1", "*"), [aLeafRec], mockObject<ACLRule>());
        const rWildTable = new AtomicRule([leafUser], Permission.of("R", true), new OneColResource("*", "*"), [aLeafRec], mockObject<ACLRule>());
        const rAllUsers = new AtomicRule([], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());

        linter.lintAtomicRulesInPlace([r1, r2, r3, rWildCol, rWildTable, rAllUsers]);

        expect(r1.sortedLintCodes).toBeEmpty();
        expect(r2.sortedLintCodes).toEqual(["ACL206"]); // identical to r1
        expect(r3.sortedLintCodes).toEqual(["ACL207"]); // opposite to r1
        expect(rWildCol.sortedLintCodes).toEqual(["ACL205"]); // table * (wildTable)
        expect(rWildTable.sortedLintCodes).toEqual(["ACL301"]);
        expect(rAllUsers.sortedLintCodes).toEqual(["ACL201"]); // permission allowed to *
    });

    it("covers RulesLinter duplicate and opposite rules", () => {
        const linter = createRulesLinter(aColTypeByColIdByTableId);
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };

        const r1 = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const rWildCol = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "*"), [aLeafRec], mockObject<ACLRule>());
        const rWildTable = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("*", "*"), [], mockObject<ACLRule>());
        const rAllUsers = new AtomicRule(
            [], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());

        linter.lintAtomicRulesInPlace([r1, rWildCol, rWildTable, rAllUsers]);

        expect(r1.sortedLintCodes).toEqual(["ACL204"]); // col * (wildCol)
        expect(rWildCol.sortedLintCodes).toBeEmpty();
        expect(rWildTable.sortedLintCodes).toBeEmpty();
        expect(rAllUsers.sortedLintCodes).toEqual(["ACL201"]); // permission allowed to *
    });


    it("covers RulesLinter duplicate and opposite rules 2", () => {
        const linter = createRulesLinter(aColTypeByColIdByTableId);
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };

        const r1 = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const rWildCol = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "*"), [], mockObject<ACLRule>());
        const rWildTable = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("*", "*"), [], mockObject<ACLRule>());
        const rAllUsers = new AtomicRule(
            [], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());

        linter.lintAtomicRulesInPlace([r1, rWildCol, rWildTable, rAllUsers]);

        expect(r1.sortedLintCodes).toBeEmpty();
        expect(rWildCol.sortedLintCodes).toEqual(["ACL205"]); // table * (wildTable)
        expect(rWildTable.sortedLintCodes).toBeEmpty();
        expect(rAllUsers.sortedLintCodes).toEqual(["ACL201"]); // permission allowed to *
    });

    it("checks email consts", () => {
        const linter = createRulesLinter(aColTypeByColIdByTableId);
        const leafUser = {
            value: "user.Email == \"mike@example.org\"",
            objDeps: new Set(["user"]),
            node: RawNode.of("Eq", [
                RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Email"]),
                RawNode.of("Const", ["mike@example.org"]),
            ])
        };

        const rule = new AtomicRule(
            [leafUser],
            Permission.of("R", true),
            new OneColResource("T1", "C1"),
            [aLeafRec],
            mockObject<ACLRule>()
        );

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR001"]);
        const lintResults = rule.sortedLintResults;
        expect(lintResults.length).toEqual(1);
        const result = lintResults[0];
        expect(result.code).toEqual("GAR001");
        expect(result.message).toEqual("Some email consts found in users condition: mike@example.org");
    });

    it("checks True/False consts", () => {
        const colTypeByColIdByTableId = new Map([
            ["T1", new Map([
                ["A", BOOL_TYPE]
            ])]
        ]);

        const linter = createRulesLinter(colTypeByColIdByTableId);
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };
        const leafRec = {
            value: "rec.A == True",
            objDeps: new Set(["rec"]),
            node: RawNode.of("Eq", [
                RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "A"]),
                RawNode.of("Const", [true]),
            ])
        };

        const rule = new AtomicRule(
            [leafUser],
            Permission.of("R", true),
            new OneColResource("T1", "C1"),
            [leafRec],
            mockObject<ACLRule>()
        );

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["ACL910"]);
        const lintResults = rule.sortedLintResults;
        expect(lintResults.length).toEqual(1);
        const result = lintResults[0];
        expect(result.code).toEqual("ACL910");
        expect(result.message).toEqual("Use of const booleans: true");
    });

    it("checks user.Name", () => {
        const linter = createRulesLinter(aColTypeByColIdByTableId);
        const leafUser = {
            value: "user.Name == \"Mike\"",
            objDeps: new Set(["user"]),
            node: RawNode.of("Eq", [
                RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Name"]),
                RawNode.of("Const", ["Mike"]),
            ])
        };

        const rule = new AtomicRule(
            [leafUser],
            Permission.of("R", true),
            new OneColResource("T1", "C1"),
            [aLeafRec],
            mockObject<ACLRule>()
        );

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR010"]);
        const lintResults = rule.sortedLintResults;
        expect(lintResults.length).toEqual(1);
        const result = lintResults[0];
        expect(result.code).toEqual("GAR010");
        expect(result.message).toEqual("Don't use user.Name, use user.Email");
    });

});
