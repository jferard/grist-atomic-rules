import {RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {PERMISSIONS} from "./fixture/permissions_constants";
import {RawNode} from "../src/garules-common";

describe("RawNode", () => {
    it("Validates child counts on unary and binary assertions (error)", () => {
        const badUnary = new RawNode("Not", [1, 2]);
        const badBinary = new RawNode("Eq", [1]);

        expect(() => badUnary.assertUnary()).toThrow();
        expect(() => badBinary.assertBinary()).toThrow();
    });

    it("Validates child counts on unary and binary assertions (not unary nor binary)", () => {
        const list = new RawNode("List", [1, 2, 3]);

        expect(() => list.assertUnary()).toThrow();
        expect(() => list.assertBinary()).toThrow();
    });

    it("Validates child counts on unary and binary assertions (success)", () => {
        const binary = new RawNode("Not", [1, 2]);
        const unary = new RawNode("Eq", [1]);

        expect(() => unary.assertUnary()).not.toThrow();
        expect(() => binary.assertBinary()).not.toThrow();
    });
});


describe("RawNodeFactory", () => {
    it("Converts JSON AST arrays into RawNode", () => {
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(["Eq", ["Name", "user"], ["Const", "Alice"]]);

        expect(rawNode).toEqual(new RawNode("Eq", [
            new RawNode("Name", ["user"]),
            new RawNode("Const", ["Alice"])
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
            new RawNode("And", [
                new RawNode("Or", [
                    new RawNode("In", [
                        new RawNode("Attr", [
                            new RawNode("Attr", [
                                new RawNode("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                        new RawNode("List", [
                            new RawNode("Const", ["WSER"])])]),
                    new RawNode("And", [
                        new RawNode("Eq", [
                            new RawNode("Attr", [
                                new RawNode("Attr", [
                                    new RawNode("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                            new RawNode("Const", ["VSER"])]),
                        new RawNode("Gt", [
                            new RawNode("Attr", [
                                new RawNode("Attr", [
                                    new RawNode("Name", ["user"]), "Team"]), "DELEGATION"]),
                            new RawNode("Attr", [
                                new RawNode("Name", ["rec"]), "ISER_DELEGATION"])])])]),
                new RawNode("Eq", [
                    new RawNode("Attr", [
                        new RawNode("Name", ["rec"]), "SERVICE"]),
                    new RawNode("Attr", [
                        new RawNode("Attr", [
                            new RawNode("Name", ["user"]), "Team"]), "SERVICE"])]),
                new RawNode("Not", [
                    new RawNode("Attr", [
                        new RawNode("Name", ["rec"]), "IDIR_SIGN_DATE"])]),
                new RawNode("Is", [
                    new RawNode("Attr", [
                        new RawNode("Name", ["newRec"]), "ISER_SIGN_DATE"]),
                    new RawNode("Const", [null])
                ])
            ])
        );
    });
});

