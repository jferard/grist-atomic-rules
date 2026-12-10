import {LitteralTranslator, Node, NodeCleaner, RawNodeFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {PERMISSIONS} from "./fixture/permissions_constants";

describe("NodeCleaner", () => {
    const cleaner = new NodeCleaner();

    it("Distributes And over Or (expand)", () => {
        // (A or B) and C -> (A and C) or (B and C)
        const a = { value: "A", objDeps: new Set<string>() };
        const b = { value: "B", objDeps: new Set<string>() };
        const c = { value: "C", objDeps: new Set<string>() };

        const tree = new Node("And", [new Node("Or", [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new Node("Or", [
            new Node("And", [a, c]),
            new Node("And", [b, c])
        ]));
    });

    it("Doesn't distribute Or over And", () => {
        // (A and B) or C -> (A and B) or C
        const a = { value: "A", objDeps: new Set<string>() };
        const b = { value: "B", objDeps: new Set<string>() };
        const c = { value: "C", objDeps: new Set<string>() };

        const tree = new Node("Or",
            [new Node("And", [a, b]), c]);
        expect(cleaner.cleanNode(tree)).toEqual(new Node("Or",
            [new Node("And", [a, b]), c]));
    });

    it("Keeps And nodes intact when children contain other And nodes without Or", () => {
        const cleaner = new NodeCleaner();
        const innerAnd1 = new Node("And", [{ value: "a", objDeps: new Set() }]);
        const innerAnd2 = new Node("And", [{ value: "b", objDeps: new Set() }]);
        const outerAnd = new Node("And", [innerAnd1, innerAnd2]);

        expect(cleaner.expand(outerAnd)).toEqual(outerAnd);
    });

    it("Flattens nested Or nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>() };
        const b = { value: "b", objDeps: new Set<string>() };
        const nestedOr = new Node("Or", [new Node("Or", [a]), b]);

        expect(cleaner.reduce(nestedOr)).toEqual(new Node("Or", [a, b]));
    });

    it("Flattens nested And nodes in reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>() };
        const b = { value: "b", objDeps: new Set<string>() };
        const nestedAnd = new Node("And", [new Node("And", [a]), b]);

        expect(cleaner.reduce(nestedAnd)).toEqual(new Node("And", [a, b]));
    });

    it("Should expand then reduce", () => {
        const factory = new RawNodeFactory();
        const cleaner = new NodeCleaner();
        const translator = new LitteralTranslator();

        const rawNode = factory.toRawNode(PERMISSIONS);
        const node = translator.replaceLitterals(rawNode);
        const finalNode = cleaner.cleanNode(node);

        expect(finalNode).toEqual(new Node("Or", [
            new Node("And", [
                {value: "user.Team.PROFIL_CODE == \"WSER\"", objDeps: new Set(["user"])},
                {value: "rec.SERVICE == user.Team.SERVICE", objDeps: new Set(["rec", "user"])},
                {value: "not rec.IDIR_SIGN_DATE", objDeps: new Set(["rec"])},
                {value: "newRec.ISER_SIGN_DATE is null", objDeps: new Set(["newRec"])},
            ]),
            new Node("And", [
                {value: "user.Team.PROFIL_CODE == \"VSER\"", objDeps: new Set(["user"])},
                {value: "user.Team.DELEGATION > rec.ISER_DELEGATION", objDeps: new Set(["rec", "user"])},
                {value: "rec.SERVICE == user.Team.SERVICE", objDeps: new Set(["rec", "user"])},
                {value: "not rec.IDIR_SIGN_DATE", objDeps: new Set(["rec"])},
                {value: "newRec.ISER_SIGN_DATE is null", objDeps: new Set(["newRec"])},
            ]),
        ]));
    });

    it("Preserves non-And child nodes inside an And node during reduce", () => {
        const cleaner = new NodeCleaner();
        const a = { value: "a", objDeps: new Set<string>() };
        const b = { value: "b", objDeps: new Set<string>() };
        const orChild = new Node("Or", [a, b]);
        const andNode = new Node("And", [orChild]);

        expect(cleaner.reduce(andNode)).toEqual(andNode);
    });
});
