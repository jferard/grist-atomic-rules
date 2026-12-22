/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {RawACLRule, RawResource, RowsFactory, RulesFactory} from "../src/grist-atomic-rules";
import {NUMERIC_TYPE} from "../src/garules-lint";

describe("RowsFactory", () => {
    it("Generates atomic CSV/ODS rows including default rules", () => {
        const rawResources: RawResource[] = [{id: 1, tableId: "Tasks", colIds: "title"}];
        const rawRules: RawACLRule[] = [{
            resource: 1,
            aclFormula: "rec.owner == user.id",
            aclFormulaParsed: ["Eq", ["Attr", ["Name", "rec"], "owner"], ["Attr", ["Name", "user"], "id"]],
            permissionsText: "+R-D",
            memo: "Owner access",
            rulePos: 1
        }];

        const factory = new RowsFactory();
        const aColTypeByColIdByTableId = new Map([
            ["T1", new Map([
                ["A", NUMERIC_TYPE]
            ])]
        ]);
        const atomicRules = new RulesFactory().createLintedRules(rawResources, rawRules, aColTypeByColIdByTableId);
        const rows = factory.atomicRulesToCSVRows(atomicRules);

        // Row 0 is header
        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter", "ParentRule"]);

        // Check custom rule rows (note: expression contains both 'rec' and 'user', so #findUsersAndRecs puts it in 'recs')
        expect(rows[1]).toEqual(["1", "*", "Read", "Tasks", "title", "rec.owner == user.id", "✅", "Owner access", "GAR140 GAR630", "Tasks[title]/rec.owner == user.id/__+R__-D__"]);
        expect(rows[2]).toEqual(["2", "*", "Delete", "Tasks", "title", "rec.owner == user.id", "❌", "Owner access", "GAR630", "Tasks[title]/rec.owner == user.id/__+R__-D__"]);

        // Remaining rows are the 4 default rules (4 permissions each = 16 rows) -> total 1 header + 2 custom + 16 default = 19 rows
        expect(rows.length).toEqual(19);
    });
});
