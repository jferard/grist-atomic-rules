import {expect, mockObject} from "earl";
import {
    ACLRule,
    AtomicRule,
    Leaf,
    OneColResource,
    Permission, rawAttr,
    rawConst, rawName,
    RawNode,
    Resource
} from "../src/garules-common";
import {
    ANY_TYPE,
    BOOL_TYPE, ColType,
    createRulesLinter,
    NUMERIC_TYPE,
    recNewRecLint,
    rulesConsistencyLintGroup,
    RulesLinter,
    TEXT_TYPE, typesLint,
    UserAttrs
} from "../src/garules-lint";
import {Extractor} from "../src/grist-atomic-rules";

describe("RulesLinter", () => {
    const aLeafRec = {
        value: "rec.A == 1",
        objDeps: new Set(["rec"]),
        node: RawNode.of("Eq", [
            rawAttr("rec", "A"),
            rawConst(1),
        ])
    };
    const aColTypeByColIdByTableId = new Map([
        ["T1", new Map([
            ["A", NUMERIC_TYPE]
        ])]
    ]);

    it("Lints a rule", () => {
        let leaf = {value: "1", objDeps: new Set(), node: rawConst(1)} as Leaf;
        const rule = new ACLRule(new Resource("table", ["col1", "col2"]), leaf, new Set([Permission.of("C", true), Permission.of("D", false)]), "", 1, "1");

        createRulesLinter(new Map()).lintRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR910"]);
    });

    it("covers RulesLinter duplicate and opposite rules", () => {
        const linter = createRulesLinter(aColTypeByColIdByTableId);
        const leafUser = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a"};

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
        const leafUser = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a"};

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
        const leafUser = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a"};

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
                rawAttr("user", "Email"),
                rawConst("mike@example.org"),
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
        const leafUser = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a"};
        const leafRec = {
            value: "rec.A == True",
            objDeps: new Set(["rec"]),
            node: RawNode.of("Eq", [
                rawAttr("rec", "A"),
                rawConst(true),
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
                rawAttr("user", "Name"),
                rawConst("Mike"),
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
        const leafUser = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: "a"};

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

        const leafRec = {value: "rec.A == 1", objDeps: new Set(["rec"]), node: null};
        const leafNewRec = {value: "newRec.A == 1", objDeps: new Set(["newRec"]), node: null};
        const leafBoth = {value: "rec.A == newRec.A", objDeps: new Set(["rec", "newRec"]), node: null};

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

    const makeReadRule = (node: RawNode) => new AtomicRule(
        [], Permission.of("R", true), new OneColResource("T1", "C1"),
        [{value: "expr", objDeps: new Set(), node}], mockObject<ACLRule>()
    );

    const makeAtomicLinter = (cols: [string, ColType][], userAttrs: UserAttrs | null = null) =>
        new RulesLinter(new Map([["T1", new Map(cols)]]), userAttrs, [], [], [typesLint], []);

    it("checks GAR230: Don't use date type in ACL", () => {
        const linter = makeAtomicLinter([["date", {type: "Date"} as ColType]]);

        const rule = makeReadRule(RawNode.of("Eq", [rawAttr("rec", "date"), rawAttr("rec", "date")]));
        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR230"]);
    });

    it("checks GAR231: Can't check equality between incompatible types", () => {
        const linter = makeAtomicLinter([["str", TEXT_TYPE], ["num", NUMERIC_TYPE]]);
        const rules = [
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "str"), rawAttr("rec", "num")])),
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "num"), rawAttr("rec", "str")])),
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "num"), rawAttr("rec", "num")])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR231"]);
        expect(rules[1].sortedLintCodes).toEqual(["GAR231"]);
        expect(rules[2].sortedLintCodes).toBeEmpty();
    });

    it("checks GAR231: Can't check equality for Choice and Bool against incompatible types", () => {
        const linter = makeAtomicLinter([["choice", {type: "Choice", values: ["A"]}], ["bool", BOOL_TYPE]]);
        const rules = [
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "choice"), rawConst(1)])),
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "bool"), rawConst(1)])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR231"]);
        expect(rules[1].sortedLintCodes).toEqual(["GAR231"]);
    });

    it("checks GAR232: Can't check order between non-numeric types", () => {
        const linter = makeAtomicLinter([["str", TEXT_TYPE]]);
        const rules = [
            makeReadRule(RawNode.of("Lt", [rawAttr("rec", "str"), rawAttr("rec", "str")])),
            makeReadRule(RawNode.of("Lt", [rawAttr("rec", "str"), rawConst(1)])),
            makeReadRule(RawNode.of("Lt", [rawConst(1), rawAttr("rec", "str")])),
            makeReadRule(RawNode.of("Lt", [rawConst(1), rawConst(2)])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR232"]);
        expect(rules[1].sortedLintCodes).toEqual(["GAR232"]);
        expect(rules[2].sortedLintCodes).toEqual(["GAR232"]);
        expect(rules[3].sortedLintCodes).toBeEmpty();
    });

    it("checks GAR233: A condition should be a boolean", () => {
        const linter = makeAtomicLinter([["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(rawAttr("rec", "num"));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR233"]);
    });

    it("checks GAR233 with const: A condition should be a boolean", () => {
        const linter = makeAtomicLinter([]);
        const rule = makeReadRule(rawConst(true));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toBeEmpty();
    });

    it("checks GAR234: Arithmetic operation between non numeric types", () => {
        const linter = makeAtomicLinter([["str", TEXT_TYPE], ["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("Eq", [
            RawNode.of("Add", [rawAttr("rec", "str"), rawAttr("rec", "num")]),
            rawConst(1),
        ]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR234"]);
    });

    it("checks GAR235: List elements of different types", () => {
        const linter = makeAtomicLinter([["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("In", [
            rawAttr("rec", "num"),
            RawNode.of("List", [rawConst(1), rawConst("a")]),
        ]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR235"]);
    });

    it("GAR530: Comparison of incompatible refs", () => {
        const linter = makeAtomicLinter([
            ["ref1", {type: "Ref", tableId: "T1"}],
            ["ref2", {type: "Ref", tableId: "T2"}],
        ]);
        const rule = makeReadRule(RawNode.of("Eq", [rawAttr("rec", "ref1"), rawAttr("rec", "ref2")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR530"]);
    });

    it("checks GAR530: Comparison of incompatible refLists", () => {
        const linter = makeAtomicLinter([
            ["refList1", {type: "RefList", tableId: "T1"}],
            ["refList2", {type: "RefList", tableId: "T2"}],
        ]);
        const rule = makeReadRule(RawNode.of("Eq", [rawAttr("rec", "refList1"), rawAttr("rec", "refList2")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR530"]);
    });

    it("checks GAR531: Avoid any type", () => {
        const linter = makeAtomicLinter([["any", ANY_TYPE]]);
        const rules = [
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "any"), rawConst(1)])),
            makeReadRule(RawNode.of("Eq", [rawConst(1), rawAttr("rec", "any")])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR531"]);
        expect(rules[1].sortedLintCodes).toEqual(["GAR531"]);
    });

    it("checks GAR532: Use not only for booleans", () => {
        const linter = makeAtomicLinter([["str", TEXT_TYPE]]);
        const rule = makeReadRule(RawNode.of("Not", [rawAttr("rec", "str")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR532"]);
    });

    it("checks GAR630: Use 'is'/'is not' for None comparison", () => {
        const linter = makeAtomicLinter([["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("Eq", [rawAttr("rec", "num"), rawConst(null)]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR630"]);
    });

    it("checks GAR631: Don't use 'is'/'is not' if it's not for None comparison", () => {
        const linter = makeAtomicLinter([["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("Is", [rawAttr("rec", "num"), rawConst(1)]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR631"]);
    });

    it("checks GAR632: And/or for booleans", () => {
        const linter = makeAtomicLinter([["str", TEXT_TYPE], ["bool", BOOL_TYPE]]);
        const rule = makeReadRule(RawNode.of("And", [rawAttr("rec", "str"), rawAttr("rec", "bool")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR632"]);
    });

    it("allows valid userAttrs and role constants without warnings", () => {
        const schema = new Map([["Users", new Map<string, ColType>([["Role", TEXT_TYPE]])]]);
        const userAttrs = {name: "Profile", tableId: "Users", lookupColId: "Email", charId: "Email"};
        const linter = new RulesLinter(schema, userAttrs, [], [], [typesLint], []);
        const rule = makeReadRule(RawNode.of("Eq", [
            rawAttr("user", "Profile", "Role"),
            rawName("OWNER"),
        ]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toBeEmpty();
    });

    it("checks GAR236: Can't check 'in' for strings if the value is not a string", () => {
        const linter = makeAtomicLinter([["str", TEXT_TYPE], ["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("In", [rawAttr("rec", "num"), rawAttr("rec", "str")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR236"]);
    });

    it("checks GAR236: Can't check 'in' for choice if the value is not a string", () => {
        const linter = makeAtomicLinter([["choice", {type: "Choice", values: ["A"]}], ["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("In", [rawAttr("rec", "num"), rawAttr("rec", "choice")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR236"]);
    });

    it("checks GAR231: 'in' with RefList and incompatible or non-Ref types", () => {
        const linter = makeAtomicLinter([
            ["refList", {type: "RefList", tableId: "T1"}],
            ["otherRef", {type: "Ref", tableId: "T2"}],
        ]);
        const rules = [
            makeReadRule(RawNode.of("In", [rawAttr("rec", "otherRef"), rawAttr("rec", "refList")])),
            makeReadRule(RawNode.of("In", [rawConst(1), rawAttr("rec", "refList")])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR231"]);
        expect(rules[1].sortedLintCodes).toEqual(["GAR231"]);
    });

    it("checks GAR531: Unknown Name in expression resolves to ANY_TYPE", () => {
        const linter = makeAtomicLinter([]);
        const rule = makeReadRule(RawNode.of("Eq", [rawName("UNKNOWN_VAR"), rawConst(1)]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR531"]);
    });

    it("checks GAR630: Unknown attribute or Comment resolves to NULL_TYPE", () => {
        const linter = makeAtomicLinter([]);
        const rules = [
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "missingCol"), rawConst(1)])),
            makeReadRule(RawNode.of("Eq", [RawNode.of("Comment", ["note"]), rawConst(1)])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR630"]);
        expect(rules[1].sortedLintCodes).toEqual(["GAR630"]);
    });

    it("allows valid user.UserID, user.<attr>.id, and empty List without warnings", () => {
        const schema = new Map([["Users", new Map<string, ColType>()]]);
        const userAttrs = {name: "Profile", tableId: "Users", lookupColId: "Email", charId: "Email"};
        const linter = new RulesLinter(schema, userAttrs, [], [], [typesLint], []);
        const rules = [
            makeReadRule(RawNode.of("Eq", [rawAttr("user", "UserID"), rawConst(42)])),
            makeReadRule(RawNode.of("In", [
                rawAttr("user", "Profile", "id"),
                RawNode.of("List", []),
            ])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toBeEmpty();
        expect(rules[1].sortedLintCodes).toBeEmpty();
    });

    it("covers rulesConsistencyLintGroup with empty array", () => {
        rulesConsistencyLintGroup([]);
    });

    it("covers cleanUpRules superseding rules", () => {
        rulesConsistencyLintGroup([]);
        const leafUser1 = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: null};
        const leafUser2 = {value: "user.Email == 'b'", objDeps: new Set(["user"]), node: null};
        const leafRec = {value: "rec.A == 1", objDeps: new Set(["rec"]), node: null};

        const r1 = new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], mockObject<ACLRule>());
        const r2 = new AtomicRule([leafUser2], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec], mockObject<ACLRule>());
        const rWildCol = new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("T1", "*"), [leafRec], mockObject<ACLRule>());
        const rWildTable = new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("*", "*"), [leafRec], mockObject<ACLRule>());

        rulesConsistencyLintGroup([r1, r2, rWildCol, rWildTable]);
        expect(r1.sortedLintCodes).toBeEmpty();
        expect(r2.sortedLintCodes).toBeEmpty();
    });

    it("covers nonWildcardTableStates and nonWildcardColStates early continues", () => {
        const leafUser1 = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: null};
        const leafUser2 = {value: "user.Email == 'b'", objDeps: new Set(["user"]), node: null};
        const leafRec1 = {value: "rec.A == 1", objDeps: new Set(["rec"]), node: null};
        const leafRec2 = {value: "rec.A == 2", objDeps: new Set(["rec"]), node: null};

        const rules = [
            new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("T1", "C1"), [leafRec1], mockObject<ACLRule>()),
            new AtomicRule([leafUser2], Permission.of("R", true), new OneColResource("T1", "C2"), [leafRec1], mockObject<ACLRule>()),
            new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("T1", "C2"), [leafRec2], mockObject<ACLRule>()),
            new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("T1", "*"), [leafRec1], mockObject<ACLRule>()),
            new AtomicRule([leafUser1], Permission.of("R", true), new OneColResource("*", "*"), [leafRec1], mockObject<ACLRule>()),
        ];

        rulesConsistencyLintGroup(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR820"]);
        expect(rules[1].sortedLintCodes).toBeEmpty();
        expect(rules[2].sortedLintCodes).toBeEmpty();
        expect(rules[3].sortedLintCodes).toEqual(["GAR821"]);
        expect(rules[4].sortedLintCodes).toBeEmpty();
    });

    it("covers GAR231: Text compared with Choice", () => {
        // Covers line 693 (type1 === "Text" && type2 === "Choice")
        const linter = makeAtomicLinter([["str", TEXT_TYPE], ["choice", {type: "Choice", values: ["A"]}]]);
        const rule = makeReadRule(RawNode.of("Eq", [rawAttr("rec", "str"), rawAttr("rec", "choice")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toBeEmpty();
    });

    it("covers GAR531: non-primitive Const fallback in getConstType", () => {
        const linter = makeAtomicLinter([]);
        const rule = makeReadRule(RawNode.of("Eq", [rawConst(undefined as unknown as null), rawConst(1)]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toEqual(["GAR531"]);
    });

    it("covers GAR231: In check with valid Ref in RefList", () => {
        // Covers lines 975-976 (valueType.tableId === containerType.tableId)
        const linter = makeAtomicLinter([
            ["ref", {type: "Ref", tableId: "T1"}],
            ["refList", {type: "RefList", tableId: "T1"}],
        ]);
        const rule = makeReadRule(RawNode.of("In", [rawAttr("rec", "ref"), rawAttr("rec", "refList")]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toBeEmpty();
    });

    it("covers getListType with homogeneous elements", () => {
        // Covers lines 1014-1015 (return { type: "List", eltType: firstType })
        const linter = makeAtomicLinter([["num", NUMERIC_TYPE]]);
        const rule = makeReadRule(RawNode.of("In", [
            rawAttr("rec", "num"),
            RawNode.of("List", [rawConst(1), rawConst(2)]),
        ]));

        linter.lintAtomicRulesInPlace([rule]);
        expect(rule.sortedLintCodes).toBeEmpty();
    });

    it("covers cleanUpRules deleting emptied CRUDState", () => {
        const u1 = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: null};
        const u2 = {value: "user.Email == 'b'", objDeps: new Set(["user"]), node: null};
        const rec = {value: "rec.A == 1", objDeps: new Set(["rec"]), node: null};

        const r1 = new AtomicRule([u1], Permission.of("R", true), new OneColResource("T1", "C1"), [rec], mockObject<ACLRule>());
        const r2 = new AtomicRule([u2], Permission.of("R", true), new OneColResource("T1", "C1"), [rec], mockObject<ACLRule>());

        rulesConsistencyLintGroup([r1, r2]);
        expect(r1.sortedLintCodes).toBeEmpty();
        expect(r2.sortedLintCodes).toBeEmpty();
    });

    it("covers nonWildcardTableStates and nonWildcardColStates early continues", () => {
        const u1 = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: null};
        const u2 = {value: "user.Email == 'b'", objDeps: new Set(["user"]), node: null};
        const rec1 = {value: "rec.A == 1", objDeps: new Set(["rec"]), node: null};
        const rec2 = {value: "rec.A == 2", objDeps: new Set(["rec"]), node: null};

        const rules = [
            new AtomicRule([u1], Permission.of("R", true), new OneColResource("T1", "C1"), [rec1], mockObject<ACLRule>()),
            new AtomicRule([u2], Permission.of("R", true), new OneColResource("T1", "C2"), [rec1], mockObject<ACLRule>()),
            new AtomicRule([u1], Permission.of("R", true), new OneColResource("T1", "C2"), [rec2], mockObject<ACLRule>()),
            new AtomicRule([u1], Permission.of("R", true), new OneColResource("T1", "*"), [rec1], mockObject<ACLRule>()),
            new AtomicRule([u1], Permission.of("R", true), new OneColResource("*", "*"), [rec1], mockObject<ACLRule>()),
        ];

        rulesConsistencyLintGroup(rules);
        expect(rules[0].sortedLintCodes).toEqual(["GAR820"]);
        expect(rules[1].sortedLintCodes).toBeEmpty();
        expect(rules[2].sortedLintCodes).toBeEmpty();
        expect(rules[3].sortedLintCodes).toEqual(["GAR821"]);
        expect(rules[4].sortedLintCodes).toBeEmpty();
    });

    it("covers Text == Choice, empty Attr, and homogeneous List", () => {
        const linter = makeAtomicLinter([
            ["str", TEXT_TYPE],
            ["num", NUMERIC_TYPE],
            ["choice", {type: "Choice", values: ["A"]}],
        ]);

        const rules = [
            makeReadRule(RawNode.of("Eq", [rawAttr("rec", "str"), rawAttr("rec", "choice")])),
            makeReadRule(RawNode.of("In", [rawAttr("rec", "num"), RawNode.of("List", [rawConst(1), rawConst(2)])])),
        ];

        linter.lintAtomicRulesInPlace(rules);
        expect(rules[0].sortedLintCodes).toBeEmpty();
        expect(rules[1].sortedLintCodes).toBeEmpty();
    });
});

describe("Extractor.gatherAttrs", () => {
    const extractor = new Extractor();

    it("gathers a single attribute on a Name", () => {
        const node = rawAttr("rec", "Email");
        expect(extractor.gatherAttrs(node)).toEqual(["rec", "Email"]);
    });

    it("gathers nested attributes in order", () => {
        const node = rawAttr("user", "Profile", "Department", "Name");
        expect(extractor.gatherAttrs(node)).toEqual(["user", "Profile", "Department", "Name"]);
    });

    it("returns an empty array when the base target is not a Name", () => {
        const attrOnConst = RawNode.of("Attr", [rawConst("literal"), "upper"]);
        expect(extractor.gatherAttrs(attrOnConst)).toEqual([]);

        const attrOnExpr = RawNode.of("Attr", [RawNode.of("Add", [rawConst(1), rawConst(2)]), "bit_length"]);
        expect(extractor.gatherAttrs(attrOnExpr)).toEqual([]);
    });

    it("handles a Name node passed directly without Attr wrappers", () => {
        const nameNode = rawName("user");
        expect(extractor.gatherAttrs(nameNode)).toEqual(["user"]);
    });
});
