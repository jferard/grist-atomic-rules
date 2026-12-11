import {
    AtomicRule,
    LitteralTranslator, NaryNode,
    NodeCleaner,
    OneColResource,
    Permissions, RawNode,
    Resource
} from "../src/grist-atomic-rules";
import {expect} from "earl";

describe("LitteralTranslator", () => {
    const translator = new LitteralTranslator();

    it("Translates reserved names, attributes, strings consts and binary operations", () => {
        const node = new RawNode("Eq", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Role"]),
            new RawNode("Const", ["Admin"])
        ]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "user.Role == \"Admin\"",
            objDeps: new Set(["user"])
        });
    });

    it("Translates reserved names, attributes, number consts and binary operations", () => {
        const node = new RawNode("Eq", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Role"]),
            new RawNode("Const", [1])
        ]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "user.Role == 1",
            objDeps: new Set(["user"])
        });
    });

    it("Translates reserved names, attributes, boolean consts and binary operations", () => {
        const node = new RawNode("Gt", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Age"]),
            new RawNode("Const", [12])
        ]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "user.Age > 12",
            objDeps: new Set(["user"])
        });
    });

    it("Translates reserved names, attributes, null consts and binary operations", () => {
        const node = new RawNode("Is", [
            new RawNode("Attr", [new RawNode("Name", ["user"]), "Role"]),
            new RawNode("Const", [null])
        ]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "user.Role is null",
            objDeps: new Set(["user"])
        });
    });

    it("Translates name without parentheses", () => {
        const node = new RawNode("Not", [new RawNode("Name", ["a"])]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "not a",
            objDeps: new Set()
        });
    });

    it("Translates attr without parentheses", () => {
        const node = new RawNode("Not", [new RawNode("Attr", [new RawNode("Name", ["a"]), "b"])]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "not a.b",
            objDeps: new Set()
        });
    });

    it("Translates const without parentheses", () => {
        const node = new RawNode("Not", [new RawNode("Const", [1])]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "not 1",
            objDeps: new Set()
        });
    });

    it("Translates binop with parentheses", () => {
        const node = new RawNode("Not", [new RawNode("Eq", [new RawNode("Name", ["a"]), new RawNode("Name", ["b"])])]);

        expect(translator.replaceLitterals(node)).toEqual({
            value: "not a == b",
            objDeps: new Set()
        });
    });


    it("Simplifies double negation", () => {
        // not(not(a)) -> a
        const doubleNot = new RawNode("Not", [new RawNode("Not", [new RawNode("Name", ["a"])])]);
        expect(translator.replaceLitterals(doubleNot)).toEqual({value: "a", objDeps: new Set()});
    });

    it("Applies De Morgan's laws (and)", () => {
        // not(a and b) -> not a or not b
        const notAnd = new RawNode("Not", [
            new RawNode("And", [new RawNode("Name", ["a"]), new RawNode("Name", ["b"])])
        ]);
        expect(translator.replaceLitterals(notAnd)).toEqual(new NaryNode("Or", [
            {value: "not a", objDeps: new Set()},
            {value: "not b", objDeps: new Set()}
        ]));
    });

    it("Applies De Morgan's laws (or", () => {
        // not(a and b) -> not a or not b
        const notOr = new RawNode("Not", [
            new RawNode("Or", [new RawNode("Name", ["a"]), new RawNode("Name", ["b"])])
        ]);
        expect(translator.replaceLitterals(notOr)).toEqual(new NaryNode("And", [
            {value: "not a", objDeps: new Set()},
            {value: "not b", objDeps: new Set()}
        ]));
    });

    it("Expands In", () => {
        const inList = new RawNode("In", [
            new RawNode("Name", ["x"]),
            new RawNode("List", [new RawNode("Const", [1]), new RawNode("Const", [2])])
        ]);

        expect(translator.replaceLitterals(inList)).toEqual(new NaryNode("Or", [
            {value: "x == 1", objDeps: new Set()},
            {value: "x == 2", objDeps: new Set()}
        ]));
    });

    it("Expands NotIn", () => {
        const inList = new RawNode("NotIn", [
            new RawNode("Name", ["x"]),
            new RawNode("List", [new RawNode("Const", [1]), new RawNode("Const", [2])])
        ]);

        expect(translator.replaceLitterals(inList)).toEqual(new NaryNode("And", [
            {value: "x != 1", objDeps: new Set()},
            {value: "x != 2", objDeps: new Set()}
        ]));
    });

    it("Applies De Morgan on Or", () => {
        const translator = new LitteralTranslator();

        const notOr = new RawNode("Not", [
            new RawNode("Or", [new RawNode("Name", ["a"]), new RawNode("Name", ["b"])])
        ]);
        expect(translator.replaceLitterals(notOr)).toEqual(new NaryNode("And", [
            { value: "not a", objDeps: new Set() },
            { value: "not b", objDeps: new Set() }
        ]));
    });

    it("Reduces a one element List (In)", () => {
        const singleIn = new RawNode("In", [
            new RawNode("Name", ["x"]),
            new RawNode("List", [new RawNode("Const", [1])])
        ]);
        expect(translator.replaceLitterals(singleIn)).toEqual({ value: "x == 1", objDeps: new Set() });
    });

    it("Reduces a one element List (NotIn)", () => {
        const nonListIn = new RawNode("NotIn", [
            new RawNode("Name", ["x"]),
            new RawNode("Attr", [new RawNode("Name", ["user"]), "roles"])
        ]);
        expect(translator.replaceLitterals(nonListIn)).toEqual({ value: "x not in user.roles", objDeps: new Set(["user"]) });

    });

    it("Handles Comment node", () => {
        const commentNode = new RawNode("Comment", ["hello"]);
        expect(translator.replaceLitterals(commentNode)).toEqual({
            value: 'err{"nodeType":"Comment","children":["hello"]}',
            objDeps: new Set()
        });
    });

    it("Does not wrap JSON primitives in parentheses for Not", () => {
        const translator = new LitteralTranslator();
        const notPrimitive = new RawNode("Not", [true]);

        expect(translator.replaceLitterals(notPrimitive)).toEqual({
            value: "not true",
            objDeps: new Set()
        });
    });
});
