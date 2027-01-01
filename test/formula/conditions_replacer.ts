import {Extractor} from "../../src/grist-atomic-rules";
import {expect} from "earl";
import {AtomicCondition, rawAttr, rawConst, rawName, RawNode} from "../../src/garules-common";
import {PERMISSIONS} from "../fixture/permissions_constants";
import {AtomicConditionsReplacer, RawNodeFactory} from "../../src/garules-formula";

describe("AtomicConditionsReplacer", () => {
    const replacer = new AtomicConditionsReplacer();

    it("Checks user.Access == OWNER", () => {
        const node = RawNode.ofCode("Eq", [
            rawAttr("user", "Access"), rawName("OWNER")]);
        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "user.Access == OWNER",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, strings consts and binary operations", () => {
        const node = RawNode.ofCode("Eq", [
            rawAttr("user", "Role"),
            rawConst("Admin")
        ]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "user.Role == \"Admin\"",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, number consts and binary operations", () => {
        const node = RawNode.ofCode("Eq", [
            rawAttr("user", "Role"),
            rawConst(1)
        ]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "user.Role == 1",
            objDeps: new Set(["user"]),
            node: node

        });
    });

    it("Translates reserved names, attributes, boolean consts and binary operations", () => {
        const node = RawNode.ofCode("Gt", [
            rawAttr("user", "Age"),
            rawConst(12)
        ]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "user.Age > 12",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, null consts and binary operations", () => {
        const node = RawNode.ofCode("Is", [
            rawAttr("user", "Role"),
            rawConst(null)
        ]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "user.Role is null",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates name without parentheses", () => {
        const aNode = rawName("a");
        const node = RawNode.ofCode("Not", [aNode]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "not a",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates attr without parentheses", () => {
        const node = RawNode.ofCode("Not", [rawAttr("a", "b")]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "not a.b",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates const without parentheses", () => {
        const node = RawNode.ofCode("Not", [rawConst(1)]);

        expect(replacer.replaceAtomicConditions(node)).toEqual({
            value: "not 1",
            objDeps: new Set(),
            node: node
        });
    });

    it("Handles Comment node", () => {
        const commentNode = RawNode.ofCode("Comment", ["hello"]);
        expect(replacer.replaceAtomicConditions(commentNode)).toEqual({
            value: 'Comment[hello]',
            objDeps: new Set(),
            node: commentNode
        });
    });

    it("Does not wrap JSON primitives in parentheses for Not", () => {
        const notPrimitive = RawNode.ofCode("Not", [true]);

        expect(replacer.replaceAtomicConditions(notPrimitive)).toEqual({
            value: "not true",
            objDeps: new Set(),
            node: notPrimitive
        });
    });

    it("handles non-list In", () => {
        const inNode = RawNode.ofCode("In", [
            rawName("a"),
            rawName("b"),
        ]);
        expect(replacer.replaceAtomicConditions(inNode)).toEqual({
            value: "a in b",
            objDeps: new Set(),
            node: inNode,
        });
    });

    it("handles arithmetic priority", () => {
        const arithmeticNode = RawNode.ofCode("Mult", [rawConst(2), RawNode.ofCode("Add", [rawConst(3), rawConst(4)])]);
        expect(replacer.replaceAtomicConditions(arithmeticNode)).toEqual({
            value: "2 * (3 + 4)",
            objDeps: new Set(),
            node: arithmeticNode,
        });
    });

    it("extracts consts", () => {
        const extractor = new Extractor();
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(PERMISSIONS);
        expect(extractor.extractConsts(rawNode)).toEqual(new Set(["WSER", "VSER", null]));
    });

    it("extracts names", () => {
        const extractor = new Extractor();
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(PERMISSIONS);
        expect(extractor.extractNames(rawNode)).toEqual(new Set(["user", "rec", "newRec"]));
    });

    it("checks weird expression", () => {
        const factory = new RawNodeFactory();
        // 10 + ["a", 2]
        const rawNode = factory.toRawNode(["Add", ["Const", 10], ["List", ["Const", "a"], ["Const", 2]]]);
        expect(rawNode).toEqual(RawNode.ofCode("Add", [
            rawConst(10),
            RawNode.ofCode("List", [rawConst("a"), rawConst(2)])
        ]));
        expect(replacer.replaceAtomicConditions(rawNode)).toEqual({
            node: rawNode,
            objDeps: new Set(),
            value: "10 + [\"a\", 2]"
        });
    });

    it("covers NodeTranslator operator precedence", () => {
        const eqWithAdd = RawNode.ofCode("Add", [
            RawNode.ofCode("Eq", [rawConst(1), rawConst(2)]),
            RawNode.ofCode("NotEq", [rawConst(4), rawConst(1)]),
        ]);
        expect((replacer.replaceAtomicConditions(eqWithAdd) as AtomicCondition).value).toEqual("(1 == 2) + (4 != 1)");
    });

    it("covers NodeTranslator operator precedence", () => {
        const notPrimitive = RawNode.ofCode("Not", [true]);
        expect((replacer.replaceAtomicConditions(notPrimitive) as AtomicCondition).value).toEqual("not true");

    });

    it("covers attr of something weird", () => {
        const eqNode = RawNode.ofCode("Eq", [rawConst(1), rawConst(1)]);
        const attrOfEq = RawNode.ofCode("Attr", [eqNode, "field"]);
        expect((replacer.replaceAtomicConditions(attrOfEq) as AtomicCondition).value).toInclude("err");
    });
});