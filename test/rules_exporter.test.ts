/// <reference path="../src/grist.d.ts" />
import {RulesExporter} from "../src/grist-atomic-rules";
import {expect} from "earl";

describe("RulesExporter", () => {
    it("Fetches tables from GristDocAPI and builds rows", async () => {
        const mockDocApi = {
            fetchTable: async (tableName: string) => {
                if (tableName === "_grist_ACLResources") {
                    return {id: [2], tableId: ["Items"], colIds: ["*"]};
                }
                return {
                    id: [1],
                    resource: [2],
                    aclFormulaParsed: ['["Const", true]'],
                    permissionsText: ["+R"],
                    memo: ["Read all"],
                    rulePos: [1]
                };
            }
        } as unknown as grist.GristDocAPI;

        const exporter = new RulesExporter();
        const rows = await exporter.buildRows(mockDocApi);

        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter"]);
        expect(rows[1]).toEqual(["1", "*", "Read", "Items", "*", "true", "✅", "Read all", "ACL201"]);
    });

    it("Handles empty aclFormulaParsed strings in buildRows", async () => {
        const mockDocApi = {
            fetchTable: async (tableName: string) => {
                if (tableName === "_grist_ACLResources") {
                    return {id: [2], tableId: ["Items"], colIds: ["*"]};
                }
                return {
                    id: [1],
                    resource: [2],
                    aclFormulaParsed: [""], // no formula
                    permissionsText: ["+R"],
                    memo: ["Empty formula"],
                    rulePos: [1]
                };
            }
        } as unknown as grist.GristDocAPI;

        const exporter = new RulesExporter();
        const rows = await exporter.buildRows(mockDocApi);

        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter"]);
        expect(rows[1]).toEqual(["1", "*", "Read", "Items", "*", "*", "✅", "Empty formula", "ACL201"]);
    });
});