import {LeafTranslator} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {NaryNode, RawNode} from "../src/garules-common";

describe("LeafTranslator", () => {
    const translator = new LeafTranslator();

    it("Checks user.Access == OWNER", () => {
        const node = new RawNode(
            "Eq", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Access"]), new RawNode("Name", ["OWNER"])]
        );
        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Access == OWNER",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, strings consts and binary operations", () => {
        const node = new RawNode("Eq", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Role"]),
            new RawNode("Const", ["Admin"])
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Role == \"Admin\"",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, number consts and binary operations", () => {
        const node = new RawNode("Eq", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Role"]),
            new RawNode("Const", [1])
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Role == 1",
            objDeps: new Set(["user"]),
            node: node

        });
    });

    it("Translates reserved names, attributes, boolean consts and binary operations", () => {
        const node = new RawNode("Gt", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Age"]),
            new RawNode("Const", [12])
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Age > 12",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates reserved names, attributes, null consts and binary operations", () => {
        const node = new RawNode("Is", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Role"]),
            new RawNode("Const", [null])
        ]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "user.Role is null",
            objDeps: new Set(["user"]),
            node: node
        });
    });

    it("Translates name without parentheses", () => {
        const aNode = new RawNode("Name", ["a"]);
        const node = new RawNode("Not", [aNode]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "not a",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates attr without parentheses", () => {
        const aNode = new RawNode("Name", ["a"]);
        const node = new RawNode("Not", [new RawNode("Attr", [aNode, "b"])]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "not a.b",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates const without parentheses", () => {
        const node = new RawNode("Not", [new RawNode("Const", [1])]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "not 1",
            objDeps: new Set(),
            node: node
        });
    });

    it("Translates binop with parentheses", () => {
        const aNode = new RawNode("Name", ["a"]);
        const bNode = new RawNode("Name", ["b"]);
        const node = new RawNode("Not", [new RawNode("Eq", [aNode, bNode])]);

        expect(translator.replaceLeaves(node)).toEqual({
            value: "a != b",
            objDeps: new Set(),
            node: new RawNode("NotEq", [aNode, bNode])
        });
    });


    it("Simplifies double negation", () => {
        // not(not(a)) -> a
        const aNode = new RawNode("Name", ["a"]);
        const doubleNot = new RawNode("Not", [new RawNode("Not", [aNode])]);
        expect(translator.replaceLeaves(doubleNot)).toEqual({
            value: "a",
            objDeps: new Set(),
            node: aNode
        });
    });

    it("Applies De Morgan's laws (and)", () => {
        // not(a and b) -> not a or not b
        const aNode = new RawNode("Name", ["a"]);
        const bNode = new RawNode("Name", ["b"]);
        const notAnd = new RawNode("Not", [
            new RawNode("And", [aNode, bNode])
        ]);
        expect(translator.replaceLeaves(notAnd)).toEqual(new NaryNode("Or", [
            {value: "not a", objDeps: new Set(),
                node: new RawNode("Not", [aNode])},
            {value: "not b", objDeps: new Set(),
                node: new RawNode("Not", [bNode])}
        ]));
    });

    it("Applies De Morgan's laws (or", () => {
        const aNode = new RawNode("Name", ["a"]);
        const bNode = new RawNode("Name", ["b"]);

        // not(a and b) -> not a or not b
        const notOr = new RawNode("Not", [
            new RawNode("Or", [aNode, bNode])
        ]);
        expect(translator.replaceLeaves(notOr)).toEqual(new NaryNode("And", [
            {value: "not a", objDeps: new Set(),
                node: new RawNode("Not", [aNode])},
            {value: "not b", objDeps: new Set(),
                node: new RawNode("Not", [bNode])}
        ]));
    });

    it("Expands In", () => {
        const xNode = new RawNode("Name", ["x"]);
        const inList = new RawNode("In", [
            xNode,
            new RawNode("List", [new RawNode("Const", [1]), new RawNode("Const", [2])])
        ]);

        expect(translator.replaceLeaves(inList)).toEqual(new NaryNode("Or", [
            {value: "x == 1", objDeps: new Set(),
                node: new RawNode("Eq", [xNode, new RawNode("Const", [1])])},
            {value: "x == 2", objDeps: new Set(),
                node: new RawNode("Eq", [xNode, new RawNode("Const", [2])])}
        ]));
    });

    it("Expands NotIn", () => {
        const xNode = new RawNode("Name", ["x"]);
        const inList = new RawNode("NotIn", [
            xNode,
            new RawNode("List", [new RawNode("Const", [1]), new RawNode("Const", [2])])
        ]);

        expect(translator.replaceLeaves(inList)).toEqual(new NaryNode("And", [
            {value: "x != 1", objDeps: new Set(),
                node: new RawNode("NotEq", [xNode, new RawNode("Const", [1])])},
            {value: "x != 2", objDeps: new Set(),
                node: new RawNode("NotEq", [xNode, new RawNode("Const", [2])])}
        ]));
    });

    it("Applies De Morgan on Or", () => {
        const aNode = new RawNode("Name", ["a"]);
        const bNode = new RawNode("Name", ["b"]);

        const notOr = new RawNode("Not", [
            new RawNode("Or", [aNode, bNode])
        ]);
        expect(translator.replaceLeaves(notOr)).toEqual(new NaryNode("And", [
            { value: "not a", objDeps: new Set(),
                node: new RawNode("Not", [aNode])},
            { value: "not b", objDeps: new Set(),
                node: new RawNode("Not", [bNode])}
        ]));
    });

    it("Reduces a one element List (In)", () => {
        const xNode = new RawNode("Name", ["x"]);
        const singleIn = new RawNode("In", [
            xNode,
            new RawNode("List", [new RawNode("Const", [1])])
        ]);
        expect(translator.replaceLeaves(singleIn)).toEqual({ value: "x == 1", objDeps: new Set(),
            node: new RawNode("Eq", [xNode, new RawNode("Const", [1])])});
    });

    it("Reduces a one element List (NotIn)", () => {
        const xNode = new RawNode("Name", ["x"]);
        const nonListIn = new RawNode("NotIn", [
            xNode,
            new RawNode("Attr", [new RawNode("Name", ["user"]), "roles"])
        ]);
        expect(translator.replaceLeaves(nonListIn)).toEqual({ value: "x not in user.roles", objDeps: new Set(["user"]),
            node: nonListIn});

    });

    it("Handles Comment node", () => {
        const commentNode = new RawNode("Comment", ["hello"]);
        expect(translator.replaceLeaves(commentNode)).toEqual({
            value: 'err{"nodeType":"Comment","children":["hello"]}',
            objDeps: new Set(),
            node: commentNode
        });
    });

    it("Does not wrap JSON primitives in parentheses for Not", () => {
        const notPrimitive = new RawNode("Not", [true]);

        expect(translator.replaceLeaves(notPrimitive)).toEqual({
            value: "not true",
            objDeps: new Set(),
            node: notPrimitive
        });
    });

    it("Translates Not Eq to Not Eq<=", () => {
        const notEq = new RawNode("Not", [new RawNode("Eq", [new RawNode("Const", [1]), new RawNode("Const", [2])])]);
        expect(translator.replaceLeaves(notEq)).toEqual({
            value: "1 != 2",
            objDeps: new Set(),
            node: new RawNode("NotEq", [new RawNode("Const", [1]), new RawNode("Const", [2])])
        });
    });

    it("handles non-list In", () => {
        const translator = new LeafTranslator();
        const inNode = new RawNode("In", [
            new RawNode("Name", ["a"]),
            new RawNode("Name", ["b"]),
        ]);
        expect(translator.replaceLeaves(inNode)).toEqual({
            value: "a in b",
            objDeps: new Set(),
            node: inNode,
        });
    });

    it("handles comment", () => {
        const translator = new LeafTranslator();
        const commentNode = new RawNode("Comment", ["hello"]);
        const res = translator.replaceLeaves(commentNode) as any;
        expect(res.value).toInclude("err");
    });
});