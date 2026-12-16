import {LeafTranslator, NodeCleaner, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {PERMISSIONS} from "./fixture/permissions_constants";
import {andNodeType, NaryNode, orNodeType, RawNode} from "../src/garules-common";

describe("NodeCleaner", () => {
    const cleaner = new NodeCleaner();

    it("Distributes And over Or (expand)", () => {
        // (A or B) and C -> (A and C) or (B and C)
        const a = { value: "A", objDeps: new Set<string>(), node: RawNode.of("Name", ["A"]) };
        const b = { value: "B", objDeps: new Set<string>(), node: RawNode.of("Name", ["B"]) };
        const c = { value: "C", objDeps: new Set<string>(), node: RawNode.of("Name", ["C"]) };

        const tree = new NaryNode(andNodeType, [new NaryNode(orNodeType, [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new NaryNode(orNodeType, [
            new NaryNode(andNodeType, [a, c]),
            new NaryNode(andNodeType, [b, c])
        ]));
    });

    it("Doesn't distribute Or over And", () => {
        // (A and B) or C -> (A and B) or C
        const a = { value: "A", objDeps: new Set<string>(), node: RawNode.of("Name", ["A"]) };
        const b = { value: "B", objDeps: new Set<string>(), node: RawNode.of("Name", ["B"]) };
        const c = { value: "C", objDeps: new Set<string>(), node: RawNode.of("Name", ["C"]) };

        const tree = new NaryNode(orNodeType,
            [new NaryNode(andNodeType, [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new NaryNode(orNodeType,
            [new NaryNode(andNodeType, [a, b]), c]));
    });

    it("Keeps And nodes intact when children contain other And nodes without Or", () => {
        const cleaner = new NodeCleaner();
        const innerAnd1 = new NaryNode(andNodeType, [{ value: "a", objDeps: new Set(), node: RawNode.of("Name", ["a"]) }]);
        const innerAnd2 = new NaryNode(andNodeType, [{ value: "b", objDeps: new Set(), node: RawNode.of("Name", ["b"]) }]);
        const outerAnd = new NaryNode(andNodeType, [innerAnd1, innerAnd2]);

        expect(cleaner.expand(outerAnd)).toEqual(outerAnd);
    });

    it("Flattens nested Or nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: RawNode.of("Name", ["a"]) };
        const b = { value: "b", objDeps: new Set<string>(), node: RawNode.of("Name", ["b"]) };
        const nestedOr = new NaryNode(orNodeType, [new NaryNode(orNodeType, [a]), b]);

        expect(cleaner.reduce(nestedOr)).toEqual(new NaryNode(orNodeType, [a, b]));
    });

    it("Flattens nested And nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: RawNode.of("Name", ["a"]) };
        const b = { value: "b", objDeps: new Set<string>(), node: RawNode.of("Name", ["b"]) };
        const nestedAnd = new NaryNode(andNodeType, [new NaryNode(andNodeType, [a]), b]);

        expect(cleaner.reduce(nestedAnd)).toEqual(new NaryNode(andNodeType, [a, b]));
    });

    it("Should expand then reduce", () => {
        const factory = new RawNodeFactory();
        const cleaner = new NodeCleaner();
        const translator = new LeafTranslator();

        const rawNode = factory.toRawNode(PERMISSIONS);
        const node = translator.replaceLeaves(rawNode);
        const finalNode = cleaner.cleanNode(node);

        expect(finalNode).toEqual(new NaryNode(orNodeType, [
            new NaryNode(andNodeType, [
                {
                    value: "user.Team.PROFIL_CODE == \"WSER\"",
                    objDeps: new Set(["user"]),
                    node: RawNode.of("Eq", [
                        RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                        RawNode.of("Const", ["WSER"])
                    ])
                }, {
                    value: "rec.SERVICE == user.Team.SERVICE",
                    objDeps: new Set(["rec", "user"]),
                    node: RawNode.of("Eq", [
                        RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "SERVICE"]),
                        RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Team"]), "SERVICE"])
                    ])
                }, {
                    value: "not rec.IDIR_SIGN_DATE",
                    objDeps: new Set(["rec"]),
                    node: RawNode.of("Not", [
                        RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "IDIR_SIGN_DATE"])
                    ])
                }, {
                    value: "newRec.ISER_SIGN_DATE is null",
                    objDeps: new Set(["newRec"]),
                    node: RawNode.of("Is", [
                        RawNode.of("Attr", [RawNode.of("Name", ["newRec"]), "ISER_SIGN_DATE"]),
                        RawNode.of("Const", [null])
                    ])
                },
            ]),
            new NaryNode(andNodeType, [
                {
                    value: "user.Team.PROFIL_CODE == \"VSER\"",
                    objDeps: new Set(["user"]),
                    node: RawNode.of("Eq", [
                        RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Team"]), "PROFIL_CODE"]),
                        RawNode.of("Const", ["VSER"])
                    ])
                }, {
                    value: "user.Team.DELEGATION > rec.ISER_DELEGATION",
                    objDeps: new Set(["rec", "user"]),
                    node: RawNode.of("Gt", [
                        RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name",  ["user"]), "Team"]), "DELEGATION"]),
                        RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "ISER_DELEGATION"])
                    ])
                }, {
                    value: "rec.SERVICE == user.Team.SERVICE",
                    objDeps: new Set(["rec", "user"]),
                    node: RawNode.of("Eq", [
                        RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "SERVICE"]),
                        RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Team"]), "SERVICE"])
                    ])
                }, {
                    value: "not rec.IDIR_SIGN_DATE",
                    objDeps: new Set(["rec"]),
                    node: RawNode.of("Not", [
                        RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "IDIR_SIGN_DATE"])
                    ])
                }, {
                    value: "newRec.ISER_SIGN_DATE is null",
                    objDeps: new Set(["newRec"]),
                    node: RawNode.of("Is", [
                        RawNode.of("Attr", [RawNode.of("Name", ["newRec"]), "ISER_SIGN_DATE"]),
                        RawNode.of("Const", [null])
                    ])
                },
            ]),
        ]));
    });

    it("Preserves non-And child nodes inside an And node during reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: RawNode.of("Name", ["a"]) };
        const b = { value: "b", objDeps: new Set<string>(), node: RawNode.of("Name", ["b"]) };
        const orChild = new NaryNode(orNodeType, [a, b]);
        const andNode = new NaryNode(andNodeType, [orChild]);

        expect(cleaner.reduce(andNode)).toEqual(andNode);
    });
});
