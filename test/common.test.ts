import {BinaryNode, NaryNode, Permission, UnaryNode} from "../src/garules-common";
import {expect} from "earl";

describe("Nodes", () => {
    it("Instantiates UnaryNode", () => {
        const leaf = {value: "1", objDeps: new Set<string>(), node: 1};
        const unary = new UnaryNode("Not", leaf);

        expect(unary.nodeType).toEqual("Not");
    });

    it("instantiates BinaryNode", () => {
        const leaf = {value: "1", objDeps: new Set<string>(), node: 1};
        const binary = new BinaryNode("Eq", leaf, leaf);

        expect(binary.nodeType).toEqual("Eq");
    });

    it("instantiates NaryNode", () => {
        const leaf = {value: "1", objDeps: new Set<string>(), node: 1};
        const binary = new NaryNode("List", [leaf, leaf]);

        expect(binary.nodeType).toEqual("List");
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
});
