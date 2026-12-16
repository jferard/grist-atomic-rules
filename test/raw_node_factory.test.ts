import {RawACLRule, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {PERMISSIONS} from "./fixture/permissions_constants";
import {JSONType, RawNode, Resource} from "../src/garules-common";

describe("RawNode", () => {
    it("Validates child counts on unary and binary assertions (error)", () => {
        const badUnary = RawNode.of("Not", [1, 2]);
        const badBinary = RawNode.of("Eq", [1]);

        expect(() => badUnary.assertUnary()).toThrow();
        expect(() => badBinary.assertBinary()).toThrow();
    });

    it("Validates child counts on unary and binary assertions (not unary nor binary)", () => {
        const list = RawNode.of("List", [1, 2, 3]);

        expect(() => list.assertUnary()).toThrow();
        expect(() => list.assertBinary()).toThrow();
    });

    it("Finds false unary", () => {
        const binary = RawNode.of("Not", [1, 2]);
        const unary = RawNode.of("Eq", [1]);

        expect(() => unary.assertUnary()).toThrow();
        expect(() => binary.assertBinary()).toThrow();
    });

    it("Validates child counts on unary and binary assertions (success)", () => {
        const binary = RawNode.of("Eq", [1, 2]);
        const unary = RawNode.of("Not", [1]);

        expect(() => unary.assertUnary()).not.toThrow();
        expect(() => binary.assertBinary()).not.toThrow();
    });
});


describe("RawNodeFactory", () => {
    it("Converts JSON AST arrays into RawNode", () => {
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(["Eq", ["Name", "user"], ["Const", "Alice"]]);

        expect(rawNode).toEqual(RawNode.of("Eq", [
            RawNode.of("Name", ["user"]),
            RawNode.of("Const", ["Alice"])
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
            RawNode.of("And", [
                RawNode.of("Or", [
                    RawNode.of("In", [
                        RawNode.of("Attr", [
                            RawNode.of("Attr", [
                                RawNode.of("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                        RawNode.of("List", [
                            RawNode.of("Const", ["WSER"])])]),
                    RawNode.of("And", [
                        RawNode.of("Eq", [
                            RawNode.of("Attr", [
                                RawNode.of("Attr", [
                                    RawNode.of("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                            RawNode.of("Const", ["VSER"])]),
                        RawNode.of("Gt", [
                            RawNode.of("Attr", [
                                RawNode.of("Attr", [
                                    RawNode.of("Name", ["user"]), "Team"]), "DELEGATION"]),
                            RawNode.of("Attr", [
                                RawNode.of("Name", ["rec"]), "ISER_DELEGATION"])])])]),
                RawNode.of("Eq", [
                    RawNode.of("Attr", [
                        RawNode.of("Name", ["rec"]), "SERVICE"]),
                    RawNode.of("Attr", [
                        RawNode.of("Attr", [
                            RawNode.of("Name", ["user"]), "Team"]), "SERVICE"])]),
                RawNode.of("Not", [
                    RawNode.of("Attr", [
                        RawNode.of("Name", ["rec"]), "IDIR_SIGN_DATE"])]),
                RawNode.of("Is", [
                    RawNode.of("Attr", [
                        RawNode.of("Name", ["newRec"]), "ISER_SIGN_DATE"]),
                    RawNode.of("Const", [null])
                ])
            ])
        );
    });

    it ("Parses an empty List", () => {
        const parsed: JSONType = ["Gt", ["Attr", ["Name", "rec"], "actions"], ["List"]];
        const factory = new RawNodeFactory();
        const rawNode = factory.toRawNode(parsed);
        expect(rawNode).toEqual(RawNode.of("Gt", [
            RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "actions"]),
            RawNode.of("List", [])
        ]));
    });
});