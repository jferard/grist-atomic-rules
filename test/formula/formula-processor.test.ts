import {ParsedFormulaProcessor} from "../../src/garules-formula";
import {PERMISSIONS} from "../fixture/permissions_constants";
import {expect} from "earl";
import {andNodeType, LogicalNaryNode, orNodeType, rawAttr, rawConst, RawNode} from "../../src/garules-common";

describe("ParsedFormulaProcessor", () => {
    const processor = ParsedFormulaProcessor.create();

    it("Should expand then reduce", () => {
        const node = processor.processParsedFormula(PERMISSIONS);

        expect(node).toEqual(new LogicalNaryNode(orNodeType, [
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
});
