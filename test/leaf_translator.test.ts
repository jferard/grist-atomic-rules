import {Extractor, LeafTranslator, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {andNodeType, Leaf, NaryNode, orNodeType, rawAttr, rawConst, rawName, RawNode} from "../src/garules-common";
import {PERMISSIONS} from "./fixture/permissions_constants";

describe("LeafTranslator", () => {
    const translator = new LeafTranslator();

    it("Checks user.Access == OWNER", () => {
        const node = RawNode.of("Eq", [
            rawAttr("user", "Access"), rawName("OWNER")]);
        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Access == OWNER",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, strings consts and binary operations", () => {
        const node = RawNode.of("Eq", [
            rawAttr("user", "Role"),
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
            rawAttr("user", "Role"),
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
            rawAttr("user", "Age"),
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
            rawAttr("user", "Role"),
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
        const node = RawNode.of("Not", [rawAttr("a", "b")]);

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
            rawName("x"),
            rawAttr("user", "roles")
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
            rawConst(10),
            RawNode.of("List", [rawConst("a"), rawConst(2)])
        ]));
        expect(translator.replaceLeaves(rawNode)).toEqual({
            node: rawNode,
            objDeps: new Set(),
            value: "10 + [\"a\", 2]"
        });
    });

    it("covers LeafTranslator operator precedence", () => {
        const translator = new LeafTranslator();

        const eqWithAdd = RawNode.of("Add", [
            RawNode.of("Eq", [rawConst(1), rawConst(2)]),
            RawNode.of("NotEq", [rawConst(4), rawConst(1)]),
        ]);
        expect((translator.replaceLeaves(eqWithAdd) as Leaf).value).toEqual("(1 == 2) + (4 != 1)");
    });

    it("covers LeafTranslator operator precedence", () => {
        const notPrimitive = RawNode.of("Not", [true]);
        expect((translator.replaceLeaves(notPrimitive) as Leaf).value).toEqual("not true");

    });

    it("covers attr of something weird", () => {
        const eqNode = RawNode.of("Eq", [rawConst(1), rawConst(1)]);
        const attrOfEq = RawNode.of("Attr", [eqNode, "field"]);
        expect((translator.replaceLeaves(attrOfEq) as Leaf).value).toInclude("err");
    });

    it("translates Not(NotEq) into Eq (==)", () => {
        const translator = new LeafTranslator();
        const node = RawNode.of("Not", [
            RawNode.of("NotEq", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual("rec.A == 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });
});

describe("LeafTranslator: Not + In / NotIn", () => {
    const translator = new LeafTranslator();

    it("translates Not(In) with a single-element list into NotEq (!=)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("In", [rawAttr("rec", "Status"), RawNode.of("List", [rawConst("Draft")])]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual('rec.Status != "Draft"');
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(In) with a multi-element list into And of NotEq (!=)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("In", [rawAttr("rec", "Status"), RawNode.of("List", [rawConst("Draft"), rawConst("Archived")])]),
        ]);

        const result = translator.replaceLeaves(node) as NaryNode;
        expect(result.nodeType).toEqual(andNodeType);
        expect(result.children.map(c => (c as Leaf).value)).toEqual([
            'rec.Status != "Draft"',
            'rec.Status != "Archived"',
        ]);
    });

    it("translates Not(In) with a non-list container into 'not in'", () => {
        const node = RawNode.of("Not", [
            RawNode.of("In", [rawAttr("user", "Email"), rawAttr("rec", "AllowedEmails")]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual("user.Email not in rec.AllowedEmails");
        expect(result.objDeps).toEqual(new Set(["user", "rec"]));
    });

    it("translates Not(NotIn) with a single-element list into Eq (==)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("NotIn", [rawAttr("rec", "Status"), RawNode.of("List", [rawConst("Active")])]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual('rec.Status == "Active"');
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(NotIn) with a multi-element list into Or of Eq (==)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("NotIn", [rawAttr("rec", "Status"), RawNode.of("List", [rawConst("Active"), rawConst("Pending")])]),
        ]);

        const result = translator.replaceLeaves(node) as NaryNode;
        expect(result.nodeType).toEqual(orNodeType);
        expect(result.children.map(c => (c as Leaf).value)).toEqual([
            'rec.Status == "Active"',
            'rec.Status == "Pending"',
        ]);
    });

    it("translates Not(NotIn) with a non-list container into 'in'", () => {
        const node = RawNode.of("Not", [
            RawNode.of("NotIn", [rawAttr("user", "Email"), rawAttr("rec", "AllowedEmails")]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual("user.Email in rec.AllowedEmails");
        expect(result.objDeps).toEqual(new Set(["user", "rec"]));
    });
});

describe("LeafTranslator: Not comparison inversions", () => {
    const translator = new LeafTranslator();

    it("translates Not(LtE) into Gt (>)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("LtE", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual("rec.A > 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(GtE) into Lt (<)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("GtE", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual("rec.A < 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(Gt) into LtE (<=)", () => {
        const node = RawNode.of("Not", [
            RawNode.of("Gt", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceLeaves(node) as Leaf;
        expect(result.value).toEqual("rec.A <= 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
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
});