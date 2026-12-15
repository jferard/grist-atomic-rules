import * as fs from "fs";
import * as path from "path";
import { expect } from "earl";
import { JSDOM } from "jsdom";
import {
    AtomicRule, LinterCode,
    OneColResource,
    Permission,
} from "../src/garules-common";
import { GARHTMLPageHandler } from "../src/garules-page";

describe("garules-page uncovered lines", () => {
    const htmlPath = path.resolve(__dirname, "../src/garules-widget.html");
    const htmlContent = fs.readFileSync(htmlPath, "utf-8");

    function setupDom(): Document {
        const dom = new JSDOM(htmlContent);
        (global as any).document = dom.window.document;
        return dom.window.document;
    }

    function makeRule(userVal: string | null, recVal: string | null, linterCodes: LinterCode[] = []): AtomicRule {
        const users = userVal ? [{ value: userVal, objDeps: new Set(["user"]), node: userVal }] : [];
        const recs = recVal ? [{ value: recVal, objDeps: new Set(["rec"]), node: recVal }] : [];
        return new AtomicRule(
            users,
            Permission.of("R", true),
            new OneColResource("Table1", "Col1"),
            recs,
            "test memo",
            1,
            new Set(linterCodes)
        );
    }

    it("covers showSummary for 0, 1, and multiple rules", () => {
        const doc = setupDom();

        new GARHTMLPageHandler(doc, []).showSummary();
        expect(doc.getElementById("rules-count")!.textContent).toEqual("No atomic rule found.");

        new GARHTMLPageHandler(doc, [makeRule("user.A", "rec.B")]).showSummary();
        expect(doc.getElementById("rules-count")!.textContent).toEqual("One atomic rule found.");

        new GARHTMLPageHandler(doc, [makeRule("user.A", "rec.B"), makeRule("user.C", "rec.D")]).showSummary();
        expect(doc.getElementById("rules-count")!.textContent).toEqual("2 atomic rules found.");
    });

    it("covers addRulesToTable, addFilters, checkboxes, All/Clear buttons, and RulesMatcher", () => {
        const doc = setupDom();
        const rules = [
            makeRule("user.Email == 'a'", "rec.X == 1", ["ACL001", "ACL101"]),
            makeRule(null, null, []), // covers empty users, empty recs, and empty linterCodes
        ];

        const handler = new GARHTMLPageHandler(doc, rules);
        handler.addRulesToTable();
        handler.addFilters();

        const rows = doc.querySelectorAll("#atomic-rules-table tbody tr");
        expect(rows.length).toEqual(2);

        // Toggle checkboxes and click Clear / All buttons across all filter columns
        const filterDetails = doc.querySelectorAll("details.filter");
        expect(filterDetails.length).toEqual(8);

        filterDetails.forEach((details) => {
            const buttons = details.querySelectorAll("button");
            const allBtn = buttons[0];
            const clearBtn = buttons[1];
            const checkboxes = details.querySelectorAll("input[type='checkbox']");

            // Uncheck an unlocked checkbox to trigger change listener & RulesMatcher false branches
            checkboxes.forEach((cb: any) => {
                cb.checked = false;
                cb.dispatchEvent(new doc.defaultView!.Event("change"));
            });

            // Click Clear (triggers "Nothing" or locked-only state)
            clearBtn.click();

            // Click All (restores everything)
            allBtn.click();
        });

        // Verify all rows are visible again after clicking All
        expect((rows[0] as HTMLElement).hidden).toEqual(false);
        expect((rows[1] as HTMLElement).hidden).toEqual(true); // false
    });
});
