import {Extractor, LeafTranslator, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {andNodeType, JSONPrimitive, NaryNode, orNodeType, RawNode} from "../src/garules-common";
import {PERMISSIONS} from "./fixture/permissions_constants";

describe("LeafTranslator", () => {
    const translator = new LeafTranslator();

    function rawConst(v: JSONPrimitive): RawNode {
        return RawNode.of("Const", [v])
    }

    function rawName(v: JSONPrimitive): RawNode {
        return RawNode.of("Name", [v])
    }

    it("Checks user.Access == OWNER", () => {
        const node = RawNode.of("Eq", [
            RawNode.of("Attr", [rawName("user"), "Access"]), rawName("OWNER")]);
        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Access == OWNER",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, strings consts and binary operations", () => {
        const node = RawNode.of("Eq", [
            RawNode.of("Attr", [rawName("user"), "Role"]),
            rawConst("Admin")
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Role == \"Admin\"",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, number consts and binary operations", () => {
        const node = RawNode.of("Eq", [
            RawNode.of("Attr", [rawName("user"), "Role"]),
            rawConst(1)
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Role == 1",
            objDeps: new Set(["user"]),
            node: node

        });
    });

    it("Translates reserved names, attributes, boolean consts and binary operations", () => {
        const node = RawNode.of("Gt", [
            RawNode.of("Attr", [rawName("user"), "Age"]),
            rawConst(12)
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Age > 12",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, null consts and binary operations", () => {
        const node = RawNode.of("Is", [
            RawNode.of("Attr", [rawName("user"), "Role"]),
            rawConst(null)
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Role is null",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates name without parentheses", () => {
        const aNode = rawName("a");
        const node = RawNode.of("Not", [aNode]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "not a",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates attr without parentheses", () => {
        const aNode = rawName("a");
        const node = RawNode.of("Not", [RawNode.of("Attr", [aNode, "b"])]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "not a.b",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates const without parentheses", () => {
        const node = RawNode.of("Not", [rawConst(1)]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "not 1",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates binop with parentheses", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");
        const node = RawNode.of("Not", [RawNode.of("Eq", [aNode, bNode])]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "a != b",
            objDeps: new Set(),
            node: RawNode.of("NotEq", [aNode, bNode])
        });
    });


    it("Simplifies double negation", () => {
        // not(not(a)) -> a
        const aNode = rawName("a");
        const doubleNot = RawNode.of("Not", [RawNode.of("Not", [aNode])]);
        expect(translator.replaceLeaves(doubleNot)).toEqual({
            value: "a",
            objDeps: new Set(),
            node: aNode
        });
    });

    it("Applies De Morgan's laws (and)", () => {
        // not(a and b) -> not a or not b
        const aNode = rawName("a");
        const bNode = rawName("b");
        const notAnd = RawNode.of("Not", [
            RawNode.of("And", [aNode, bNode])
        ]);
        expect(translator.replaceLeaves(notAnd)).toEqual(new NaryNode(orNodeType, [
            {value: "not a", objDeps: new Set(),
                node: RawNode.of("Not", [aNode])},
            {value: "not b", objDeps: new Set(),
                node: RawNode.of("Not", [bNode])}
        ]));
    });

    it("Applies De Morgan's laws (or", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");

        // not(a and b) -> not a or not b
        const notOr = RawNode.of("Not", [
            RawNode.of("Or", [aNode, bNode])
        ]);
        expect(translator.replaceLeaves(notOr)).toEqual(new NaryNode(andNodeType, [
            {value: "not a", objDeps: new Set(),
                node: RawNode.of("Not", [aNode])},
            {value: "not b", objDeps: new Set(),
                node: RawNode.of("Not", [bNode])}
        ]));
    });

    it("Expands In", () => {
        const xNode = rawName("x");
        const inList = RawNode.of("In", [
            xNode,
            RawNode.of("List", [rawConst(1), rawConst(2)])
        ]);

        expect(translator.replaceLeaves(inList)).toEqual(new NaryNode(orNodeType, [
            {value: "x == 1", objDeps: new Set(),
                node: RawNode.of("Eq", [xNode, rawConst(1)])},
            {value: "x == 2", objDeps: new Set(),
                node: RawNode.of("Eq", [xNode, rawConst(2)])}
        ]));
    });

    it("Expands NotIn", () => {
        const xNode = rawName("x");
        const inList = RawNode.of("NotIn", [
            xNode,
            RawNode.of("List", [rawConst(1), rawConst(2)])
        ]);

        expect(translator.replaceLeaves(inList)).toEqual(new NaryNode(andNodeType, [
            {value: "x != 1", objDeps: new Set(),
                node: RawNode.of("NotEq", [xNode, rawConst(1)])},
            {value: "x != 2", objDeps: new Set(),
                node: RawNode.of("NotEq", [xNode, rawConst(2)])}
        ]));
    });

    it("Applies De Morgan on Or", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");

        const notOr = RawNode.of("Not", [
            RawNode.of("Or", [aNode, bNode])
        ]);
        expect(translator.replaceLeaves(notOr)).toEqual(new NaryNode(andNodeType, [
            { value: "not a", objDeps: new Set(),
                node: RawNode.of("Not", [aNode])},
            { value: "not b", objDeps: new Set(),
                node: RawNode.of("Not", [bNode])}
        ]));
    });

    it("Reduces a one element List (In)", () => {
        const xNode = rawName("x");
        const singleIn = RawNode.of("In", [
            xNode,
            RawNode.of("List", [rawConst(1)])
        ]);
        expect(translator.replaceLeaves(singleIn)).toEqual({ value: "x == 1", objDeps: new Set(),
            node: RawNode.of("Eq", [xNode, rawConst(1)])});
    });

    it("Reduces a one element List (NotIn)", () => {
        const xNode = rawName("x");
        const nonListIn = RawNode.of("NotIn", [
            xNode,
            RawNode.of("Attr", [rawName("user"), "roles"])
        ]);
        expect(translator.replaceLeaves(nonListIn)).toEqual({ value: "x not in user.roles", objDeps: new Set(["user"]),
            node: nonListIn});

    });

    it("Handles Comment node", () => {
        const commentNode = RawNode.of("Comment", ["hello"]);
        expect(translator.replaceLeaves(commentNode)).toEqual({
            value: 'Comment[hello]',
            objDeps: new Set(),
            node: commentNode
        });
    });

    it("Does not wrap JSON primitives in parentheses for Not", () => {
        const notPrimitive = RawNode.of("Not", [true]);

        expect(translator.replaceLeaves(notPrimitive)).toEqual({
            value: "not true",
            objDeps: new Set(),
            node: notPrimitive
        });
    });

    it("Translates Not Eq to Not Eq<=", () => {
        const notEq = RawNode.of("Not", [RawNode.of("Eq", [rawConst(1), rawConst(2)])]);
        expect(translator.replaceLeaves(notEq)).toEqual({
            value: "1 != 2",
            objDeps: new Set(),
            node: RawNode.of("NotEq", [rawConst(1), rawConst(2)])
        });
    });

    it("handles non-list In", () => {
        const translator = new LeafTranslator();
        const inNode = RawNode.of("In", [
            rawName("a"),
            rawName("b"),
        ]);
        expect(translator.replaceLeaves(inNode)).toEqual({
            value: "a in b",
            objDeps: new Set(),
            node: inNode,
        });
    });

    it("handles arithmetic priority", () => {
        const translator = new LeafTranslator();
        const arithmeticNode = RawNode.of("Mult", [rawConst(2), RawNode.of("Add", [rawConst(3), rawConst(4)])]);
        expect(translator.replaceLeaves(arithmeticNode)).toEqual({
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

    it ("checks weird expression", () => {
        const translator = new LeafTranslator();
        const factory = new RawNodeFactory();
        // 10 + ["a", 2]
        const rawNode = factory.toRawNode(["Add", ["Const", 10], ["List", ["Const", "a"], ["Const", 2]]]);
        expect(rawNode).toEqual(RawNode.of("Add", [
            RawNode.of("Const", [10]),
            RawNode.of("List", [RawNode.of("Const", ["a"]), RawNode.of("Const", [2])])
        ]));
        expect(translator.replaceLeaves(rawNode)).toEqual({
            node: rawNode,
            objDeps: new Set(),
            value: "10 + [\"a\", 2]"
        });
    })
});