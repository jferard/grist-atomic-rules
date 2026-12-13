import {LeafTranslator, NodeCleaner, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {PERMISSIONS} from "./fixture/permissions_constants";
import {NaryNode, RawNode} from "../src/garules-common";

describe("NodeCleaner", () => {
    const cleaner = new NodeCleaner();

    it("Distributes And over Or (expand)", () => {
        // (A or B) and C -> (A and C) or (B and C)
        const a = { value: "A", objDeps: new Set<string>(), node: new RawNode("Name", ["A"]) };
        const b = { value: "B", objDeps: new Set<string>(), node: new RawNode("Name", ["B"]) };
        const c = { value: "C", objDeps: new Set<string>(), node: new RawNode("Name", ["C"]) };

        const tree = new NaryNode("And", [new NaryNode("Or", [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new NaryNode("Or", [
            new NaryNode("And", [a, c]),
            new NaryNode("And", [b, c])
        ]));
    });

    it("Doesn't distribute Or over And", () => {
        // (A and B) or C -> (A and B) or C
        const a = { value: "A", objDeps: new Set<string>(), node: new RawNode("Name", ["A"]) };
        const b = { value: "B", objDeps: new Set<string>(), node: new RawNode("Name", ["B"]) };
        const c = { value: "C", objDeps: new Set<string>(), node: new RawNode("Name", ["C"]) };

        const tree = new NaryNode("Or",
            [new NaryNode("And", [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new NaryNode("Or",
            [new NaryNode("And", [a, b]), c]));
    });

    it("Keeps And nodes intact when children contain other And nodes without Or", () => {
        const cleaner = new NodeCleaner();
        const innerAnd1 = new NaryNode("And", [{ value: "a", objDeps: new Set(), node: new RawNode("Name", ["a"]) }]);
        const innerAnd2 = new NaryNode("And", [{ value: "b", objDeps: new Set(), node: new RawNode("Name", ["b"]) }]);
        const outerAnd = new NaryNode("And", [innerAnd1, innerAnd2]);

        expect(cleaner.expand(outerAnd)).toEqual(outerAnd);
    });

    it("Flattens nested Or nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: new RawNode("Name", ["a"]) };
        const b = { value: "b", objDeps: new Set<string>(), node: new RawNode("Name", ["b"]) };
        const nestedOr = new NaryNode("Or", [new NaryNode("Or", [a]), b]);

        expect(cleaner.reduce(nestedOr)).toEqual(new NaryNode("Or", [a, b]));
    });

    it("Flattens nested And nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: new RawNode("Name", ["a"]) };
        const b = { value: "b", objDeps: new Set<string>(), node: new RawNode("Name", ["b"]) };
        const nestedAnd = new NaryNode("And", [new NaryNode("And", [a]), b]);

        expect(cleaner.reduce(nestedAnd)).toEqual(new NaryNode("And", [a, b]));
    });

    it("Should expand then reduce", () => {
        const factory = new RawNodeFactory();
        const cleaner = new NodeCleaner();
        const translator = new LeafTranslator();

        const rawNode = factory.toRawNode(PERMISSIONS);
        const node = translator.replaceLeaves(rawNode);
        const finalNode = cleaner.cleanNode(node);

        expect(finalNode).toEqual(new NaryNode("Or", [
            new NaryNode("And", [
                {
                    value: "user.Team.PROFIL_CODE == \"WSER\"",
                    objDeps: new Set(["user"]),
                    node: new RawNode("Eq", [
                        new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                        new RawNode("Const", ["WSER"])
                    ])
                }, {
                    value: "rec.SERVICE == user.Team.SERVICE",
                    objDeps: new Set(["rec", "user"]),
                    node: new RawNode("Eq", [
                        new RawNode("Attr", [new RawNode("Name", ["rec"]), "SERVICE"]),
                        new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Team"]), "SERVICE"])
                    ])
                }, {
                    value: "not rec.IDIR_SIGN_DATE",
                    objDeps: new Set(["rec"]),
                    node: new RawNode("Not", [
                        new RawNode("Attr", [new RawNode("Name", ["rec"]), "IDIR_SIGN_DATE"])
                    ])
                }, {
                    value: "newRec.ISER_SIGN_DATE is null",
                    objDeps: new Set(["newRec"]),
                    node: new RawNode("Is", [
                        new RawNode("Attr", [new RawNode("Name", ["newRec"]), "ISER_SIGN_DATE"]),
                        new RawNode("Const", [null])
                    ])
                },
            ]),
            new NaryNode("And", [
                {
                    value: "user.Team.PROFIL_CODE == \"VSER\"",
                    objDeps: new Set(["user"]),
                    node: new RawNode("Eq", [
                        new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                        new RawNode("Const", ["VSER"])
                    ])
                }, {
                    value: "user.Team.DELEGATION > rec.ISER_DELEGATION",
                    objDeps: new Set(["rec", "user"]),
                    node: new RawNode("Gt", [
                        new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name",  ["user"]), "Team"]), "DELEGATION"]),
                        new RawNode("Attr", [new RawNode("Name", ["rec"]), "ISER_DELEGATION"])
                    ])
                }, {
                    value: "rec.SERVICE == user.Team.SERVICE",
                    objDeps: new Set(["rec", "user"]),
                    node: new RawNode("Eq", [
                        new RawNode("Attr", [new RawNode("Name", ["rec"]), "SERVICE"]),
                        new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Team"]), "SERVICE"])
                    ])
                }, {
                    value: "not rec.IDIR_SIGN_DATE",
                    objDeps: new Set(["rec"]),
                    node: new RawNode("Not", [
                        new RawNode("Attr", [new RawNode("Name", ["rec"]), "IDIR_SIGN_DATE"])
                    ])
                }, {
                    value: "newRec.ISER_SIGN_DATE is null",
                    objDeps: new Set(["newRec"]),
                    node: new RawNode("Is", [
                        new RawNode("Attr", [new RawNode("Name", ["newRec"]), "ISER_SIGN_DATE"]),
                        new RawNode("Const", [null])
                    ])
                },
            ]),
        ]));
    });

    it("Preserves non-And child nodes inside an And node during reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: new RawNode("Name", ["a"]) };
        const b = { value: "b", objDeps: new Set<string>(), node: new RawNode("Name", ["b"]) };
        const orChild = new NaryNode("Or", [a, b]);
        const andNode = new NaryNode("And", [orChild]);

        expect(cleaner.reduce(andNode)).toEqual(andNode);
    });
});
