import {NodeTranslator, NodeCleaner, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {PERMISSIONS} from "./fixture/permissions_constants";
import {andNodeType, LogicalNaryNode, orNodeType, rawAttr, rawConst, rawName, RawNode} from "../src/garules-common";

describe("NodeCleaner", () => {
    const cleaner = new NodeCleaner();

    it("Distributes And over Or (expand)", () => {
        // (A or B) and C -> (A and C) or (B and C)
        const a = { value: "A", objDeps: new Set<string>(), node: rawName("A") };
        const b = { value: "B", objDeps: new Set<string>(), node: rawName("B") };
        const c = { value: "C", objDeps: new Set<string>(), node: rawName("C") };

        const tree = new LogicalNaryNode(andNodeType, [new LogicalNaryNode(orNodeType, [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new LogicalNaryNode(orNodeType, [
            new LogicalNaryNode(andNodeType, [a, c]),
            new LogicalNaryNode(andNodeType, [b, c])
        ]));
    });

    it("Doesn't distribute Or over And", () => {
        // (A and B) or C -> (A and B) or C
        const a = { value: "A", objDeps: new Set<string>(), node: rawName("A") };
        const b = { value: "B", objDeps: new Set<string>(), node: rawName("B") };
        const c = { value: "C", objDeps: new Set<string>(), node: rawName("C") };

        const tree = new LogicalNaryNode(orNodeType,
            [new LogicalNaryNode(andNodeType, [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new LogicalNaryNode(orNodeType,
            [new LogicalNaryNode(andNodeType, [a, b]), c]));
    });

    it("Keeps And nodes intact when children contain other And nodes without Or", () => {
        const cleaner = new NodeCleaner();
        const innerAnd1 = new LogicalNaryNode(andNodeType, [{ value: "a", objDeps: new Set(), node: rawName("a") }]);
        const innerAnd2 = new LogicalNaryNode(andNodeType, [{ value: "b", objDeps: new Set(), node: rawName("b") }]);
        const outerAnd = new LogicalNaryNode(andNodeType, [innerAnd1, innerAnd2]);

        expect(cleaner.expand(outerAnd)).toEqual(outerAnd);
    });

    it("Flattens nested Or nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: rawName("a") };
        const b = { value: "b", objDeps: new Set<string>(), node: rawName("b") };
        const nestedOr = new LogicalNaryNode(orNodeType, [new LogicalNaryNode(orNodeType, [a]), b]);

        expect(cleaner.reduce(nestedOr)).toEqual(new LogicalNaryNode(orNodeType, [a, b]));
    });

    it("Flattens nested And nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: rawName("a") };
        const b = { value: "b", objDeps: new Set<string>(), node: rawName("b") };
        const nestedAnd = new LogicalNaryNode(andNodeType, [new LogicalNaryNode(andNodeType, [a]), b]);

        expect(cleaner.reduce(nestedAnd)).toEqual(new LogicalNaryNode(andNodeType, [a, b]));
    });

    it("Should expand then reduce", () => {
        const factory = new RawNodeFactory();
        const cleaner = new NodeCleaner();
        const translator = new NodeTranslator();

        const rawNode = factory.toRawNode(PERMISSIONS);
        const node = translator.replaceAtomicConditions(rawNode);
        const finalNode = cleaner.cleanNode(node);

        expect(finalNode).toEqual(new LogicalNaryNode(orNodeType, [
            new LogicalNaryNode(andNodeType, [
                {
                    value: "user.Team.PROFIL_CODE == \"WSER\"",
                    objDeps: new Set(["user"]),
                    node: RawNode.ofCode("Eq", [
                        rawAttr("user", "Team", "PROFIL_CODE"),
                        rawConst("WSER")
                    ])
                }, {
                    value: "rec.SERVICE == user.Team.SERVICE",
                    objDeps: new Set(["rec", "user"]),
                    node: RawNode.ofCode("Eq", [
                        rawAttr("rec", "SERVICE"),
                        rawAttr("user", "Team", "SERVICE")
                    ])
                }, {
                    value: "not rec.IDIR_SIGN_DATE",
                    objDeps: new Set(["rec"]),
                    node: RawNode.ofCode("Not", [
                        rawAttr("rec", "IDIR_SIGN_DATE")
                    ])
                }, {
                    value: "newRec.ISER_SIGN_DATE is null",
                    objDeps: new Set(["newRec"]),
                    node: RawNode.ofCode("Is", [
                        rawAttr("newRec", "ISER_SIGN_DATE"),
                        rawConst(null)
                    ])
                },
            ]),
            new LogicalNaryNode(andNodeType, [
                {
                    value: "user.Team.PROFIL_CODE == \"VSER\"",
                    objDeps: new Set(["user"]),
                    node: RawNode.ofCode("Eq", [
                        rawAttr("user", "Team", "PROFIL_CODE"),
                        rawConst("VSER")
                    ])
                }, {
                    value: "user.Team.DELEGATION > rec.ISER_DELEGATION",
                    objDeps: new Set(["rec", "user"]),
                    node: RawNode.ofCode("Gt", [
                        rawAttr("user", "Team", "DELEGATION"),
                        rawAttr("rec", "ISER_DELEGATION")
                    ])
                }, {
                    value: "rec.SERVICE == user.Team.SERVICE",
                    objDeps: new Set(["rec", "user"]),
                    node: RawNode.ofCode("Eq", [
                        rawAttr("rec", "SERVICE"),
                        rawAttr("user", "Team", "SERVICE")
                    ])
                }, {
                    value: "not rec.IDIR_SIGN_DATE",
                    objDeps: new Set(["rec"]),
                    node: RawNode.ofCode("Not", [
                        rawAttr("rec", "IDIR_SIGN_DATE")
                    ])
                }, {
                    value: "newRec.ISER_SIGN_DATE is null",
                    objDeps: new Set(["newRec"]),
                    node: RawNode.ofCode("Is", [
                        rawAttr("newRec", "ISER_SIGN_DATE"),
                        rawConst(null)
                    ])
                },
            ]),
        ]));
    });

    it("Preserves non-And child nodes inside an And node during reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>(), node: rawName("a") };
        const b = { value: "b", objDeps: new Set<string>(), node: rawName("b") };
        const orChild = new LogicalNaryNode(orNodeType, [a, b]);
        const andNode = new LogicalNaryNode(andNodeType, [orChild]);

        expect(cleaner.reduce(andNode)).toEqual(andNode);
    });
});
