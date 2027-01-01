import {expect} from "earl";
import {PERMISSIONS} from "../fixture/permissions_constants";
import {JSONType, rawAttr, rawConst, rawName, RawNode} from "../../src/garules-common";
import {RawNodeFactory} from "../../src/garules-formula";

describe("RawNode", () => {
    it("Validates child counts on unary and binary assertions (error)", () => {
        expect(() => RawNode.ofCode("Not", [1, 2])).toThrow();
        expect(() => RawNode.ofCode("Eq", [1])).toThrow();
    });

    it("Validates child counts on unary and binary assertions (not unary nor binary)", () => {
        const list = RawNode.ofCode("List", [1, 2, 3]);

        expect(() => RawNode.assertUnary(list)).toThrow();
        expect(() => RawNode.assertBinary(list)).toThrow();
    });

    it("Validates child counts on unary and binary assertions (success)", () => {
        const binary = RawNode.ofCode("Eq", [1, 2]);
        const unary = RawNode.ofCode("Not", [1]);

        expect(() => RawNode.assertUnary(unary)).not.toThrow();
        expect(() => RawNode.assertBinary(binary)).not.toThrow();
    });
});


describe("RawNodeFactory", () => {
    it("Converts JSON AST arrays into RawNode", () => {
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(["Eq", ["Name", "user"], ["Const", "Alice"]]);

        expect(rawNode).toEqual(RawNode.ofCode("Eq", [
            rawName("user"),
            rawConst("Alice")
        ]));
    });

    it("Throws on invalid node types or dictionary inputs", () => {
        const factory = new RawNodeFactory();
        expect(() => factory.toRawNode(["InvalidOp", 1])).toThrow("Invalid node type: InvalidOp");
        expect(() => factory.toRawNode({bad: "object"})).toThrow("Dictionary not supported");
    });

    it("Converts PERMISSIONS arrays into RawNode", () => {
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(PERMISSIONS);

        expect(rawNode).toEqual(
            RawNode.ofCode("And", [
                RawNode.ofCode("Or", [
                    RawNode.ofCode("In", [
                        rawAttr("user", "Team", "PROFIL_CODE"),
                        RawNode.ofCode("List", [rawConst("WSER")])]),
                    RawNode.ofCode("And", [
                        RawNode.ofCode("Eq", [
                            rawAttr("user", "Team", "PROFIL_CODE"),
                            rawConst("VSER")]),
                        RawNode.ofCode("Gt", [
                            rawAttr("user", "Team", "DELEGATION"),
                            rawAttr("rec", "ISER_DELEGATION")])
                    ])
                ]),
                RawNode.ofCode("Eq", [
                    rawAttr("rec", "SERVICE"),
                    rawAttr("user", "Team", "SERVICE")
                ]),
                RawNode.ofCode("Not", [
                    rawAttr("rec", "IDIR_SIGN_DATE")]),
                RawNode.ofCode("Is", [
                    rawAttr("newRec", "ISER_SIGN_DATE"),
                    rawConst(null)
                ])
            ])
        );
    });

    it ("Parses an empty List", () => {
        const parsed: JSONType = ["Gt", ["Attr", ["Name", "rec"], "actions"], ["List"]];
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(parsed);
        expect(rawNode).toEqual(RawNode.ofCode("Gt", [
            rawAttr("rec", "actions"),
            RawNode.ofCode("List", [])
        ]));
    });
});