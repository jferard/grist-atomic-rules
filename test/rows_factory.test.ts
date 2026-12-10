/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {RawACLRule, RawACLRuleProcessor, RawResource, RowsFactory} from "../src/grist-atomic-rules";

describe("RowsFactory", () => {
    it("Generates atomic CSV/ODS rows including default rules", () => {
        const rawResources: RawResource[] = [{id: 1, tableId: "Tasks", colIds: "title"}];
        const rawRules: RawACLRule[] = [{
            resource: 1,
            aclFormulaParsed: ["Eq", ["Attr", ["Name", "rec"], "owner"], ["Attr", ["Name", "user"], "id"]],
            permissionsText: "+R-D",
            memo: "Owner access",
            rulePos: 1
        }];

        const factory = new RowsFactory();
        const rows = factory.createRows(rawResources, rawRules);

        // Row 0 is header
        expect(rows[0]).toEqual(["N", "Utilisateur", "Opération", "Table", "Colonne", "Expression", "Autorisé", "Mémo"]);

        // Check custom rule rows (note: expression contains both 'rec' and 'user', so #findUsersAndRecs puts it in 'recs')
        expect(rows[1]).toEqual(["1", "*", "Lire", "Tasks", "title", "rec.owner == user.id", "✅", "Owner access"]);
        expect(rows[2]).toEqual(["2", "*", "Supprimer", "Tasks", "title", "rec.owner == user.id", "❌", "Owner access"]);

        // Remaining rows are the 4 default rules (4 permissions each = 16 rows) -> total 1 header + 2 custom + 16 default = 19 rows
        expect(rows.length).toEqual(19);
    });
});
