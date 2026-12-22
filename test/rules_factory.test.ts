/// <reference path="../src/grist.d.ts" />
import {expect} from "earl";

import {RulesFactory} from "../src/grist-atomic-rules";

describe("RulesFactory", () => {
    it("covers RulesFactory with empty aclFormulaParsed", async () => {
        const mockDocApi = {
            fetchTable: async (tableId: string): Promise<grist.TableData> => {
                switch (tableId) {
                    case "_grist_ACLResources":
                        return {id: [2], tableId: ["Table1"], colIds: ["*"]};
                    case "_grist_ACLRules":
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
                    case "_grist_Tables":
                        return {
                            id: [],
                        };
                    case "_grist_Tables_column":
                        return {
                            id: [],
                        };
                    default:
                        throw Error(tableId);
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
        expect(rules[0].sortedLintCodes).toEqual(["GAR140"]);
    });
});