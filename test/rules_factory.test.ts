/// <reference path="../src/grist.d.ts" />
import {RulesFactory} from "../src/grist-atomic-rules";
import {expect} from "earl";
import {LintResult, missingMemo, wildcardPermission} from "../src/garules-lint";
import {compareStrings} from "../src/garules-common";

describe("RulesFactory", () => {
    it("covers RulesFactory with empty aclFormulaParsed", async () => {
        const mockDocApi = {
            fetchTable: async (tableId: string): Promise<grist.TableData> => {
                if (tableId === "_grist_ACLResources") {
                    return {id: [2], tableId: ["Table1"], colIds: ["*"]};
                } else if (tableId === "_grist_ACLRules") {
                    return {
                        id: [1],
                        resource: [2],
                        aclFormula: [""],
                        aclFormulaParsed: [""],
                        permissionsText: ["+R"],
                        memo: ["ok"],
                        rulePos: [0.5],
                        userAttributes: [""],
                    };
                } else {
                    throw new Error();
                }
            },
        } as any;

        const factory = new RulesFactory();
        const rules = await factory.createAtomicRules(mockDocApi);
        expect(rules[0].users).toBeEmpty();
        expect(rules[0].resource.tableId).toEqual("Table1");
        expect(rules[0].resource.colId).toEqual("*");
        expect(rules[0].recs).toBeEmpty();
        expect(rules[0].permission.code).toEqual("R");
        expect(rules[0].permission.value).toBeTruthy();
        expect(rules[0].memo).toEqual("ok");
        expect(rules[0].sortedLintCodes).toEqual(["ACL201"]);
    });
});