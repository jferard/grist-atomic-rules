import {
    ACLRule,
    asFinal, assertNever, AtomicRule,
    BinaryNode,
    eqNodeType, FinalNode, getOrDefault, LintResult,
    listNodeType,
    NaryNode,
    notNodeType, OneColResource, orNodeType,
    Permission, rawConst,
    UnaryNode
} from "../src/garules-common";
import {expect, mockObject} from "earl";

describe("Nodes", () => {
    it("Instantiates UnaryNode", () => {
        const condition = {value: "1", objDeps: new Set<string>(), node: 1};
        const unary = new UnaryNode(notNodeType, condition);

        expect(unary.nodeType).toEqual(notNodeType);
    });

    it("Instantiates BinaryNode", () => {
        const condition = {value: "1", objDeps: new Set<string>(), node: 1};
        const binary = new BinaryNode(eqNodeType, condition, condition);

        expect(binary.nodeType).toEqual(eqNodeType);
    });

    it("Instantiates NaryNode", () => {
        const condition = {value: "1", objDeps: new Set<string>(), node: 1};
        const binary = new NaryNode(listNodeType, [condition, condition]);

        expect(binary.nodeType).toEqual(listNodeType);
    });

    it("covers asFinal with FinalNode and invalid NaryNode", () => {
        const condition = {value: "1", objDeps: new Set<string>(), node: rawConst(1)};
        const finalNode = new FinalNode([condition]);
        expect(asFinal(finalNode)).toEqual(finalNode);

        const orNode = new NaryNode(orNodeType, [condition]);
        expect(() => asFinal(orNode)).toThrow("Should be final or atomic condition: Or (A)");
    });
});

describe("Permission", () => {
    it("compares permissions with same code", () => {
        const pReadFalse = Permission.of("R", false);
        const pReadTrue = Permission.of("R", true);
        expect(Permission.cmp(pReadFalse, pReadTrue)).toEqual(-1);
    });

    it("compares same permissions", () => {
        const pReadTrue = Permission.of("R", true);
        expect(Permission.cmp(pReadTrue, pReadTrue)).toEqual(0);
    });

    it("compares permissions with different code", () => {
        const pCreateTrue = Permission.of("C", true);
        const pReadTrue = Permission.of("R", true);
        expect(Permission.cmp(pCreateTrue, pReadTrue)).toEqual(-1);
    });

    it("checks permissions summary", () => {
        const pCreateTrue = Permission.of("C", true);
        const pReadTrue = Permission.of("R", true);
        const pUpdateFalse = Permission.of("U", false);
        let summary = Permission.summary(new Set([pUpdateFalse, pCreateTrue, pReadTrue]));
        expect(summary).toEqual("+C+R-U____");
    });

    it("checks permissions summary 2", () => {
        const pCreateFalse = Permission.of("C", false);
        const pUpdateFalse = Permission.of("U", false);
        const pDeleteFalse = Permission.of("D", false);
        let summary = Permission.summary(new Set([pUpdateFalse, pDeleteFalse, pCreateFalse]));
        expect(summary).toEqual("-C__-U-D__");
    });
});

describe("Rule", () => {
    it("covers AtomicRule.hasSameUsers and hasSameRecs", () => {
        const recCond1 = {value: "rec.A == 1", objDeps: new Set(["rec"]), node: rawConst(1)};
        const recCond2 = {value: "rec.A == 2", objDeps: new Set(["rec"]), node: rawConst(2)};
        const userCond1 = {value: "user.Email == 'a'", objDeps: new Set(["user"]), node: rawConst("a")};

        const r1 = new AtomicRule([userCond1], Permission.of("R", true), new OneColResource("T", "C"), [recCond1], mockObject<ACLRule>());
        const r2 = new AtomicRule([userCond1], Permission.of("R", true), new OneColResource("T", "C"), [recCond1], mockObject<ACLRule>());
        const r3 = new AtomicRule([], Permission.of("R", true), new OneColResource("T", "C"), [recCond2], mockObject<ACLRule>());

        expect(r1.hasSameUsers(r2)).toEqual(true);
        expect(r1.hasSameUsers(r3)).toEqual(false);
        expect(r1.hasSameRecs(r2)).toEqual(true);
        expect(r1.hasSameRecs(r3)).toEqual(false);
    });

    it("covers LintResult.message and LintResult.cmpResults", () => {
        const lint = {code: "GAR001", level: "info" as const, messageTemplate: "Hello {{name}}"};
        const res1 = new LintResult(lint, {name: "Alice"});
        const res2 = new LintResult(lint, {role: "Admin"});
        const res3 = new LintResult(lint);

        expect(res1.message).toEqual("Hello Alice");
        expect(res3.message).toEqual("Hello {{name}}");
        expect(LintResult.cmpResults(res1, res2)).toBeLessThan(0);
        expect(LintResult.cmpResults(res3, res3)).toEqual(0);
    });
});

describe("Misc", () => {
    it("covers assertNever", () => {
        expect(() => assertNever("unexpected" as never)).toThrow("Unhandled discriminated union member");
    });

    it("covers getOrDefault", () => {
        const map = new Map<string, number[]>();
        const first = getOrDefault(map, "key", () => [1]);
        const second = getOrDefault(map, "key", () => [2]);

        expect(first).toEqual([1]);
        expect(second).toEqual([1]);
    });
});
