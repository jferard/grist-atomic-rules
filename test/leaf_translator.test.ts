import {Extractor, NodeTranslator, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {andNodeType, AtomicCondition, LogicalNaryNode, orNodeType, rawAttr, rawConst, rawName, RawNode} from "../src/garules-common";
import {PERMISSIONS} from "./fixture/permissions_constants";

describe("NodeTranslator", () => {
    const translator = new NodeTranslator();

    it("Checks user.Access == OWNER", () => {
        const node = RawNode.ofCode("Eq", [
            rawAttr("user", "Access"), rawName("OWNER")]);
        expect(translator.replaceAtomicConditions(node)).toEqual({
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

        expect(translator.replaceAtomicConditions(node)).toEqual({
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

        expect(translator.replaceAtomicConditions(node)).toEqual({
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

        expect(translator.replaceAtomicConditions(node)).toEqual({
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

        expect(translator.replaceAtomicConditions(node)).toEqual({
            value: "user.Role is null",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates name without parentheses", () => {
        const aNode = rawName("a");
        const node = RawNode.ofCode("Not", [aNode]);

        expect(translator.replaceAtomicConditions(node)).toEqual({
            value: "not a",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates attr without parentheses", () => {
        const node = RawNode.ofCode("Not", [rawAttr("a", "b")]);

        expect(translator.replaceAtomicConditions(node)).toEqual({
            value: "not a.b",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates const without parentheses", () => {
        const node = RawNode.ofCode("Not", [rawConst(1)]);

        expect(translator.replaceAtomicConditions(node)).toEqual({
            value: "not 1",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates binop with parentheses", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");
        const node = RawNode.ofCode("Not", [RawNode.ofCode("Eq", [aNode, bNode])]);

        expect(translator.replaceAtomicConditions(node)).toEqual({
            value: "a != b",
            objDeps: new Set(),
            node: RawNode.ofCode("NotEq", [aNode, bNode])
        });
    });


    it("Applies De Morgan's laws (and)", () => {
        // not(a and b) -> not a or not b
        const aNode = rawName("a");
        const bNode = rawName("b");
        const notAnd = RawNode.ofCode("Not", [
            RawNode.ofCode("And", [aNode, bNode])
        ]);
        expect(translator.replaceAtomicConditions(notAnd)).toEqual(new LogicalNaryNode(orNodeType, [
            {value: "not a", objDeps: new Set(),
                node: RawNode.ofCode("Not", [aNode])},
            {value: "not b", objDeps: new Set(),
                node: RawNode.ofCode("Not", [bNode])}
        ]));
    });

    it("Applies De Morgan's laws (or", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");

        // not(a and b) -> not a or not b
        const notOr = RawNode.ofCode("Not", [
            RawNode.ofCode("Or", [aNode, bNode])
        ]);
        expect(translator.replaceAtomicConditions(notOr)).toEqual(new LogicalNaryNode(andNodeType, [
            {value: "not a", objDeps: new Set(),
                node: RawNode.ofCode("Not", [aNode])},
            {value: "not b", objDeps: new Set(),
                node: RawNode.ofCode("Not", [bNode])}
        ]));
    });

    it("Expands In", () => {
        const xNode = rawName("x");
        const inList = RawNode.ofCode("In", [
            xNode,
            RawNode.ofCode("List", [rawConst(1), rawConst(2)])
        ]);

        expect(translator.replaceAtomicConditions(inList)).toEqual(new LogicalNaryNode(orNodeType, [
            {value: "x == 1", objDeps: new Set(),
                node: RawNode.ofCode("Eq", [xNode, rawConst(1)])},
            {value: "x == 2", objDeps: new Set(),
                node: RawNode.ofCode("Eq", [xNode, rawConst(2)])}
        ]));
    });

    it("Expands NotIn", () => {
        const xNode = rawName("x");
        const inList = RawNode.ofCode("NotIn", [
            xNode,
            RawNode.ofCode("List", [rawConst(1), rawConst(2)])
        ]);

        expect(translator.replaceAtomicConditions(inList)).toEqual(new LogicalNaryNode(andNodeType, [
            {value: "x != 1", objDeps: new Set(),
                node: RawNode.ofCode("NotEq", [xNode, rawConst(1)])},
            {value: "x != 2", objDeps: new Set(),
                node: RawNode.ofCode("NotEq", [xNode, rawConst(2)])}
        ]));
    });

    it("Applies De Morgan on Or", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");

        const notOr = RawNode.ofCode("Not", [
            RawNode.ofCode("Or", [aNode, bNode])
        ]);
        expect(translator.replaceAtomicConditions(notOr)).toEqual(new LogicalNaryNode(andNodeType, [
            { value: "not a", objDeps: new Set(),
                node: RawNode.ofCode("Not", [aNode])},
            { value: "not b", objDeps: new Set(),
                node: RawNode.ofCode("Not", [bNode])}
        ]));
    });

    it("Reduces a one element List (In)", () => {
        const xNode = rawName("x");
        const singleIn = RawNode.ofCode("In", [
            xNode,
            RawNode.ofCode("List", [rawConst(1)])
        ]);
        expect(translator.replaceAtomicConditions(singleIn)).toEqual({ value: "x == 1", objDeps: new Set(),
            node: RawNode.ofCode("Eq", [xNode, rawConst(1)])});
    });

    it("Reduces a one element List (NotIn)", () => {
        const xNode = rawName("x");
        const nonListIn = RawNode.ofCode("NotIn", [
            rawName("x"),
            rawAttr("user", "roles")
        ]);
        expect(translator.replaceAtomicConditions(nonListIn)).toEqual({ value: "x not in user.roles", objDeps: new Set(["user"]),
            node: nonListIn});

    });

    it("Handles Comment node", () => {
        const commentNode = RawNode.ofCode("Comment", ["hello"]);
        expect(translator.replaceAtomicConditions(commentNode)).toEqual({
            value: 'Comment[hello]',
            objDeps: new Set(),
            node: commentNode
        });
    });

    it("Does not wrap JSON primitives in parentheses for Not", () => {
        const notPrimitive = RawNode.ofCode("Not", [true]);

        expect(translator.replaceAtomicConditions(notPrimitive)).toEqual({
            value: "not true",
            objDeps: new Set(),
            node: notPrimitive
        });
    });

    it("Translates Not Eq to Not Eq<=", () => {
        const notEq = RawNode.ofCode("Not", [RawNode.ofCode("Eq", [rawConst(1), rawConst(2)])]);
        expect(translator.replaceAtomicConditions(notEq)).toEqual({
            value: "1 != 2",
            objDeps: new Set(),
            node: RawNode.ofCode("NotEq", [rawConst(1), rawConst(2)])
        });
    });

    it("handles non-list In", () => {
        const translator = new NodeTranslator();
        const inNode = RawNode.ofCode("In", [
            rawName("a"),
            rawName("b"),
        ]);
        expect(translator.replaceAtomicConditions(inNode)).toEqual({
            value: "a in b",
            objDeps: new Set(),
            node: inNode,
        });
    });

    it("handles arithmetic priority", () => {
        const translator = new NodeTranslator();
        const arithmeticNode = RawNode.ofCode("Mult", [rawConst(2), RawNode.ofCode("Add", [rawConst(3), rawConst(4)])]);
        expect(translator.replaceAtomicConditions(arithmeticNode)).toEqual({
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
        const translator = new NodeTranslator();
        const factory = new RawNodeFactory();
        // 10 + ["a", 2]
        const rawNode = factory.toRawNode(["Add", ["Const", 10], ["List", ["Const", "a"], ["Const", 2]]]);
        expect(rawNode).toEqual(RawNode.ofCode("Add", [
            rawConst(10),
            RawNode.ofCode("List", [rawConst("a"), rawConst(2)])
        ]));
        expect(translator.replaceAtomicConditions(rawNode)).toEqual({
            node: rawNode,
            objDeps: new Set(),
            value: "10 + [\"a\", 2]"
        });
    });

    it("covers NodeTranslator operator precedence", () => {
        const translator = new NodeTranslator();

        const eqWithAdd = RawNode.ofCode("Add", [
            RawNode.ofCode("Eq", [rawConst(1), rawConst(2)]),
            RawNode.ofCode("NotEq", [rawConst(4), rawConst(1)]),
        ]);
        expect((translator.replaceAtomicConditions(eqWithAdd) as AtomicCondition).value).toEqual("(1 == 2) + (4 != 1)");
    });

    it("covers NodeTranslator operator precedence", () => {
        const notPrimitive = RawNode.ofCode("Not", [true]);
        expect((translator.replaceAtomicConditions(notPrimitive) as AtomicCondition).value).toEqual("not true");

    });

    it("covers attr of something weird", () => {
        const eqNode = RawNode.ofCode("Eq", [rawConst(1), rawConst(1)]);
        const attrOfEq = RawNode.ofCode("Attr", [eqNode, "field"]);
        expect((translator.replaceAtomicConditions(attrOfEq) as AtomicCondition).value).toInclude("err");
    });

    it("translates Not(NotEq) into Eq (==)", () => {
        const translator = new NodeTranslator();
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("NotEq", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual("rec.A == 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });
});

describe("NodeTranslator: Not + In / NotIn", () => {
    const translator = new NodeTranslator();

    it("translates Not(In) with a single-element list into NotEq (!=)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("In", [rawAttr("rec", "Status"), RawNode.ofCode("List", [rawConst("Draft")])]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual('rec.Status != "Draft"');
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(In) with a multi-element list into And of NotEq (!=)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("In", [rawAttr("rec", "Status"), RawNode.ofCode("List", [rawConst("Draft"), rawConst("Archived")])]),
        ]);

        const result = translator.replaceAtomicConditions(node) as LogicalNaryNode;
        expect(result.nodeType).toEqual(andNodeType);
        expect(result.children.map(c => (c as AtomicCondition).value)).toEqual([
            'rec.Status != "Draft"',
            'rec.Status != "Archived"',
        ]);
    });

    it("translates Not(In) with a non-list container into 'not in'", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("In", [rawAttr("user", "Email"), rawAttr("rec", "AllowedEmails")]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual("user.Email not in rec.AllowedEmails");
        expect(result.objDeps).toEqual(new Set(["user", "rec"]));
    });

    it("translates Not(NotIn) with a single-element list into Eq (==)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("NotIn", [rawAttr("rec", "Status"), RawNode.ofCode("List", [rawConst("Active")])]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual('rec.Status == "Active"');
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(NotIn) with a multi-element list into Or of Eq (==)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("NotIn", [rawAttr("rec", "Status"), RawNode.ofCode("List", [rawConst("Active"), rawConst("Pending")])]),
        ]);

        const result = translator.replaceAtomicConditions(node) as LogicalNaryNode;
        expect(result.nodeType).toEqual(orNodeType);
        expect(result.children.map(c => (c as AtomicCondition).value)).toEqual([
            'rec.Status == "Active"',
            'rec.Status == "Pending"',
        ]);
    });

    it("translates Not(NotIn) with a non-list container into 'in'", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("NotIn", [rawAttr("user", "Email"), rawAttr("rec", "AllowedEmails")]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual("user.Email in rec.AllowedEmails");
        expect(result.objDeps).toEqual(new Set(["user", "rec"]));
    });
});

describe("NodeTranslator: Not comparison inversions", () => {
    const translator = new NodeTranslator();

    it("translates Not(LtE) into Gt (>)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("LtE", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual("rec.A > 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(GtE) into Lt (<)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("GtE", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual("rec.A < 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("translates Not(Gt) into LtE (<=)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("Gt", [rawAttr("rec", "A"), rawConst(1)]),
        ]);

        const result = translator.replaceAtomicConditions(node) as AtomicCondition;
        expect(result.value).toEqual("rec.A <= 1");
        expect(result.objDeps).toEqual(new Set(["rec"]));
    });

    it("Simplifies double negation", () => {
        // not(not(a)) -> a
        const aNode = rawName("a");
        const doubleNot = RawNode.ofCode("Not", [RawNode.ofCode("Not", [aNode])]);
        expect(translator.replaceAtomicConditions(doubleNot)).toEqual({
            value: "a",
            objDeps: new Set(),
            node: aNode
        });
    });
});