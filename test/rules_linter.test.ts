import {expect, mockObject} from "earl";
import {ACLRule, AtomicRule, Leaf, OneColResource, Permission, RawNode, Resource} from "../src/garules-common";
import {
    BOOL_TYPE,
    createRulesLinter,
    NUMERIC_TYPE,
    RulesLinter,
    TEXT_TYPE,
    rulesConsistencyLintGroup, recNewRecLint
} from "../src/garules-lint";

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
        expect(rule.sortedLintCodes).toEqual(["GAR910"]);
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
        expect(r2.sortedLintCodes).toEqual(["GAR823"]); // identical to r1
        expect(r3.sortedLintCodes).toEqual(["GAR824"]); // opposite to r1
        expect(rWildCol.sortedLintCodes).toEqual(["GAR821"]); // table * (wildTable)
        expect(rWildTable.sortedLintCodes).toEqual(["GAR630"]);
        expect(rAllUsers.sortedLintCodes).toEqual(["GAR140"]); // permission allowed to *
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

        expect(r1.sortedLintCodes).toEqual(["GAR820"]); // col * (wildCol)
        expect(rWildCol.sortedLintCodes).toBeEmpty();
        expect(rWildTable.sortedLintCodes).toBeEmpty();
        expect(rAllUsers.sortedLintCodes).toEqual(["GAR140"]); // permission allowed to *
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
        expect(rWildCol.sortedLintCodes).toEqual(["GAR821"]); // table * (wildTable)
        expect(rWildTable.sortedLintCodes).toBeEmpty();
        expect(rAllUsers.sortedLintCodes).toEqual(["GAR140"]); // permission allowed to *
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
        expect(rule.sortedLintCodes).toEqual(["GAR950"]);
        const lintResults = rule.sortedLintResults;
        expect(lintResults.length).toEqual(1);
        const result = lintResults[0];
        expect(result.code).toEqual("GAR950");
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
        expect(rule.sortedLintCodes).toEqual(["GAR610"]);
        const lintResults = rule.sortedLintResults;
        expect(lintResults.length).toEqual(1);
        const result = lintResults[0];
        expect(result.code).toEqual("GAR610");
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
        expect(rule.sortedLintCodes).toEqual(["GAR146"]);
        const lintResults = rule.sortedLintResults;
        expect(lintResults.length).toEqual(1);
        const result = lintResults[0];
        expect(result.code).toEqual("GAR146");
        expect(result.message).toEqual("Don't use user.Name, use user.Email");
    });

    it("checks wildcard", () => {
        const leafUser = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a" };

        const r1 = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const r2 = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "C2"), [aLeafRec], mockObject<ACLRule>());
        const r3 = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "C2"), [aLeafRec], mockObject<ACLRule>());
        const r4 = new AtomicRule(
            [leafUser], Permission.of("R", false), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const rWildCol = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("T1", "*"), [aLeafRec], mockObject<ACLRule>());
        const rWildTable = new AtomicRule(
            [leafUser], Permission.of("R", true), new OneColResource("*", "*"), [aLeafRec], mockObject<ACLRule>());
        const r5 = new AtomicRule(
            [leafUser], Permission.of("C", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const r6 = new AtomicRule(
            [leafUser], Permission.of("D", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());
        const rAllUsers = new AtomicRule(
            [], Permission.of("R", true), new OneColResource("T1", "C1"), [aLeafRec], mockObject<ACLRule>());

        rulesConsistencyLintGroup([r1, r2, r3, r4, rWildCol, rWildTable, r5, r6, rAllUsers]);

        expect(r1.sortedLintCodes).toBeEmpty();
        expect(r2.sortedLintCodes).toBeEmpty();
        expect(r3.sortedLintCodes).toEqual(["GAR820", "GAR823"]); // col * (wildCol) + r2 identical
        expect(r4.sortedLintCodes).toEqual(["GAR824"]); // r1 opposite
        expect(rWildCol.sortedLintCodes).toEqual(["GAR821"]); // table * (wildTable)
        expect(rWildTable.sortedLintCodes).toBeEmpty();
        expect(r5.sortedLintCodes).toEqual(["GAR550"]);
        expect(r6.sortedLintCodes).toEqual(["GAR522", "GAR550"]);
        expect(rAllUsers.sortedLintCodes).toBeEmpty();
    });

    it("tests recNewRecLint", () => {
        // Assumes recNewRecLint is exported, or pass it to new RulesLinter
        const linter = new RulesLinter(new Map(), null, [], [], [recNewRecLint], []);

        const leafRec = { value: "rec.A == 1", objDeps: new Set(["rec"]), node: null };
        const leafNewRec = { value: "newRec.A == 1", objDeps: new Set(["newRec"]), node: null };
        const leafBoth = { value: "rec.A == newRec.A", objDeps: new Set(["rec", "newRec"]), node: null };

        const rCreateWithRec = new AtomicRule([], Permission.of("C", true), new OneColResource("T1", "C1"), [leafRec], mockObject<ACLRule>());
        const rReadWithNewRec = new AtomicRule([], Permission.of("R", true), new OneColResource("T1", "C1"), [leafNewRec], mockObject<ACLRule>());
        const rDeleteWithNewRec = new AtomicRule([], Permission.of("D", true), new OneColResource("T1", "C1"), [leafNewRec], mockObject<ACLRule>());
        const rUpdateOnlyNewRec = new AtomicRule([], Permission.of("U", true), new OneColResource("T1", "C1"), [leafNewRec], mockObject<ACLRule>());
        const rUpdateValid = new AtomicRule([], Permission.of("U", true), new OneColResource("T1", "C1"), [leafBoth], mockObject<ACLRule>());

        linter.lintAtomicRulesInPlace([
            rCreateWithRec,
            rReadWithNewRec,
            rDeleteWithNewRec,
            rUpdateOnlyNewRec,
            rUpdateValid,
        ]);

        expect(rCreateWithRec.sortedLintCodes).toEqual(["GAR510"]); // Create: use 'newRec', not 'rec'
        expect(rReadWithNewRec.sortedLintCodes).toEqual(["GAR520"]); // Read/Delete: name 'newRec' is not defined
        expect(rDeleteWithNewRec.sortedLintCodes).toEqual(["GAR520"]); // Read/Delete: name 'newRec' is not defined
        expect(rUpdateOnlyNewRec.sortedLintCodes).toEqual(["GAR141"]); // Update: checks 'newRec' but not 'rec'
        expect(rUpdateValid.sortedLintCodes).toBeEmpty();
    });
});
