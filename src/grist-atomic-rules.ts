/*
   Copyright 2026 DGFiP / DTNum / Fabrique Numérique

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
import {OdsDocument} from "odf-kit";
import {GARHTMLPageHandler} from "./garules-page";
import {
    ACLRule,
    ALLOWED,
    asFinal,
    AtomicCondition,
    atomicConditionsToExpression,
    AtomicRule,
    attrNodeType,
    constNodeType,
    CrudLitteral,
    eqNodeType,
    FinalNode,
    FinalNodeOrAtomicCondition,
    FORBIDDEN,
    getOrDefault,
    isAtomicCondition,
    isCrudLitteral,
    isJSONPrimitive,
    JSONPrimitive,
    JSONType,
    LogicalNaryNode,
    LogicalNaryNodeOrAtomicCondition,
    nameNodeType,
    OneColResource,
    orNodeType,
    Permission,
    rawAttr,
    rawName,
    RawNode,
    RawNodeOrPrimitive,
    Resource
} from "./garules-common";
import {ColType, createRulesLinter, UserAttrs} from "./garules-lint";
import {ParsedFormulaProcessor} from "./garules-formula";

/** straight from the table */
export interface RawACLRule {
    resource: number;
    aclFormula: string;
    aclFormulaParsed: JSONType;
    permissionsText: string; // eg. "+CRU-D"
    memo: string;
    rulePos: number;
}

export interface RawResource {
    id: number;
    tableId: string;
    colIds: string; // comma separated string
}

/** Interprets the chain "+CRU-D" as a Permissions object */
export function parseACLPermissionsText(text: string | null): Set<Permission> {
    const perms = new Set<Permission>();
    if (text === null) {
        return perms;
    }

    let sign = "?";
    for (const ch of text) {
        if (ch === "+" || ch === "-") {
            sign = ch;
        } else if (isCrudLitteral(ch)) {
            let permission = Permission.of(ch, (sign === "+"));
            perms.add(permission);
        } else {
            throw new Error(`Invalid permission character: ${ch}`);
        }
    }
    return perms;
}


const DEFAULT_POS = 9999;

const DEFAULT_ACL_RULES: ACLRule[] = [
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == OWNER",
        objDeps: new Set(["user"]),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("OWNER")
        ])
    }, parseACLPermissionsText("+CRUD"), "fixed default rules (OWNER)", DEFAULT_POS, "user.Access == OWNER"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == EDITOR",
        objDeps: new Set(["user"]),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("EDITOR")
        ])
    }, parseACLPermissionsText("+CRUD"), "fixed default rules (EDITOR)", DEFAULT_POS, "user.Access == EDITOR"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == VIEWER",
        objDeps: new Set(["user"]),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("EDITOR")
        ])
    }, parseACLPermissionsText("+R-CUD"), "fixed default rules (VIEWER)", DEFAULT_POS, "user.Access == VIEWER"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "*",
        objDeps: new Set(),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("EDITOR")
        ])
    }, parseACLPermissionsText("-CRUD"), "fixed default rules (all)", DEFAULT_POS, ""),
];


/** Mapping right code → label */
export const NAME_BY_PERMISSION_CODE: Record<CrudLitteral, string> = {
    C: "Create",
    R: "Read",
    U: "Update",
    D: "Delete",
    S: "Structure",
};

export const PERMISSION_CODE_BY_NAME: Record<string, CrudLitteral> = {
    Create: "C",
    Read: "R",
    Update: "U",
    Delete: "D",
    Structure: "S",
};


export class RawACLRuleProcessor {
    private resourceById: Map<number, Resource>;
    private formulaProcessor: ParsedFormulaProcessor;

    static create(resourceById: Map<number, Resource>): RawACLRuleProcessor {
        return new RawACLRuleProcessor(
            resourceById, ParsedFormulaProcessor.create());
    }

    private constructor(resourceById: Map<number, Resource>, formulaProcessor: ParsedFormulaProcessor) {
        this.resourceById = resourceById;
        this.formulaProcessor = formulaProcessor;
    }

    processRawRules(rawRules: RawACLRule[]): ACLRule[] {
        /**
         * Transforms a RawACLRule list into an ACLRule
         * Adds default rules.
         * */
        const allRules: ACLRule[] = [];
        for (const rawRule of rawRules) {
            const rule = this.processRawRule(rawRule);
            if (rule !== null) {
                allRules.push(rule);
            }
        }
        allRules.push(...DEFAULT_ACL_RULES);
        return allRules;
    }

    /** Processes a raw rule into an array of atomic rules */
    processRawRule(rawRule: RawACLRule): ACLRule | null {
        const resource = this.resourceById.get(rawRule.resource);
        if (!resource) {
            throw new Error(`Resource ${rawRule.resource} not found`);
        }

        const tableId = resource.tableId;
        if (tableId === "*SPECIAL") { // ignore seed rules
            return null;
        }
        let finalNode = this.extractNode(rawRule);
        const permissions = parseACLPermissionsText(rawRule.permissionsText);
        return new ACLRule(resource, finalNode, permissions, rawRule.memo, rawRule.rulePos, rawRule.aclFormula);
    }

    private extractNode(rawRule: RawACLRule): LogicalNaryNodeOrAtomicCondition {
        return this.formulaProcessor.processParsedFormula(rawRule.aclFormulaParsed);
    }
}

export class RulesAtomizer {
    atomizeRules(rules: ACLRule[]) {
        const atomicRules = rules.flatMap(rule => this.atomizeRule(rule));
        return atomicRules.sort(AtomicRule.compare);
    }

    atomizeRule(aclRule: ACLRule): AtomicRule[] {
        const node = aclRule.node;
        if (node instanceof LogicalNaryNode && node.nodeType === orNodeType) {
            // each node Or is split into several rules
            const result: AtomicRule[] = [];
            for (const child of node.children) {
                result.push(...this.secureToAtomic(aclRule, child));
            }
            return result;
        } else {
            return this.secureToAtomic(aclRule, node);
        }
    }

    private secureToAtomic(aclRule: ACLRule, node: LogicalNaryNodeOrAtomicCondition): AtomicRule[] {
        const finalNode = asFinal(node);
        return this.toAtomic(aclRule, finalNode);
    }

    private toAtomic(aclRule: ACLRule, node: FinalNodeOrAtomicCondition): AtomicRule[] {
        const helper = new NodeHelper();
        let {users, recs} = helper.findUsersAndRecs(node);

        const result: AtomicRule[] = [];
        for (const colId of aclRule.resource.colIds) {
            const resource = new OneColResource(aclRule.resource.tableId, colId);
            for (const permission of [...aclRule.permissions].sort(Permission.cmp)) {
                const atomicRule = new AtomicRule(
                    users, permission, resource, recs, aclRule, new Set(aclRule.lintResults));
                result.push(atomicRule);
            }
        }
        return result;
    }
}

export class Extractor {
    extractConsts(node: RawNodeOrPrimitive): Set<JSONPrimitive> {
        const ret = new Set<JSONPrimitive>();
        const stack: RawNodeOrPrimitive[] = [node];
        while (stack.length > 0) {
            const cur = stack.pop()!;

            if (isJSONPrimitive(cur)) {
                continue;
            }

            const nodeType = cur.nodeType;
            if (nodeType === constNodeType) {
                ret.add(cur.children[0] as JSONPrimitive);
            } else {
                stack.push(...cur.children);
            }
        }
        return ret;
    }

    extractNames(node: RawNodeOrPrimitive): Set<string> {
        const ret = new Set<string>();
        const stack: RawNodeOrPrimitive[] = [node];
        while (stack.length > 0) {
            const cur = stack.pop()!;

            if (isJSONPrimitive(cur)) {
                continue;
            }

            const nodeType = cur.nodeType;
            if (nodeType === nameNodeType) {
                ret.add(cur.children[0] as string);
            } else {
                stack.push(...cur.children);
            }
        }
        return ret;
    }

    extractUserAttrs(node: RawNodeOrPrimitive): Array<Array<string>> {
        const attrNodes = new Set<RawNode>();
        const stack: RawNodeOrPrimitive[] = [node];
        while (stack.length > 0) {
            const cur = stack.pop()!;

            if (isJSONPrimitive(cur)) {
                continue;
            }

            const nodeType = cur.nodeType;
            if (nodeType === attrNodeType) {
                attrNodes.add(cur as RawNode);
            } else {
                stack.push(...cur.children);
            }
        }

        const ret = [];
        for (const attrNode of attrNodes) {
            const nameAndAttrs = this.gatherAttrs(attrNode);
            if (nameAndAttrs.length === 0) {
                continue;
            }
            const [name, ...attrs] = nameAndAttrs;
            if (name === "user" && attrs.length > 0) {
                ret.push(attrs);
            }
        }
        return ret;
    }

    gatherAttrs(attrNode: RawNode): string[] {
        const attrs = [];
        let cur = attrNode;
        while (cur.nodeType === attrNodeType) {
            let [target, attr] = cur.children;
            attrs.unshift(attr as string);
            cur = target as RawNode;
        }
        if (cur.nodeType === nameNodeType) {
            const name = cur.children[0] as string;
            return [name, ...attrs];
        } else {
            console.warn(`Attr of ${cur}`);
            return []
        }
    }
}

export class NodeHelper {
    /**
     * Search for users (`user.*`) and records (`rec.*` ou `newRec.*`)
     *
     * Returns two arrays `[recExpressions, userExpressions]`
     */
    findUsersAndRecs(node: FinalNodeOrAtomicCondition): { users: AtomicCondition[], recs: AtomicCondition[] } {
        const users: Set<AtomicCondition> = new Set();
        const recs: Set<AtomicCondition> = new Set();

        function walkCondition(condition: AtomicCondition) {
            if (condition.objDeps.has("rec") || condition.objDeps.has("newRec")) {
                recs.add(condition);
            } else if (condition.objDeps.has("user")) {
                users.add(condition);
            } else if (condition.value !== "") {
                recs.add(condition);
            }
        }

        if (isAtomicCondition(node)) {
            walkCondition(node);
        } else if (node instanceof FinalNode) {
            for (const child of node.children) {
                walkCondition(child);
            }
        }
        return {users: Array.from(users).sort(), recs: Array.from(recs).sort()};
    }
}

export class RowsFactory {
    atomicRulesToCSVRows(atomicRules: AtomicRule[]): string[][] {
        const rows: string[][] = [];

        const header = [
            "N",
            "User",
            "Action",
            "Table",
            "Column",
            "Expression",
            "Status",
            "Memo",
            "Linter",
            "ParentRule",
        ];
        rows.push(header);

        let n = 0;
        for (const rule of atomicRules) {
            n += 1;
            let row = this.atomicRuleToCSVRow(rule, n);
            rows.push(row);
        }
        return rows;
    }

    private atomicRuleToCSVRow(rule: AtomicRule, n: number) {
        const usersExpression = atomicConditionsToExpression(rule.users);
        const recExpression = atomicConditionsToExpression(rule.recs);

        const operation = NAME_BY_PERMISSION_CODE[rule.permission.code];
        return [
            n.toString(),
            usersExpression,
            operation ?? "",
            rule.resource.tableId,
            rule.resource.colId,
            recExpression,
            rule.permission.value ? ALLOWED : FORBIDDEN,
            rule.memo,
            rule.sortedLintCodes.join(" "),
            rule.parentRule.summary(),
        ];
    }
}

export class RulesFactory {
    async createAtomicRules(docApi: grist.GristDocAPI): Promise<AtomicRule[]> {
        const resourceTable = await docApi.fetchTable("_grist_ACLResources");
        const rulesTable = await docApi.fetchTable("_grist_ACLRules");
        let userAttrs = this.findUserAttrs(rulesTable);

        const tablesTable = await docApi.fetchTable("_grist_Tables");
        const columnsTable = await docApi.fetchTable("_grist_Tables_column");

        let colTypeByColIdByTableId = this.findColumnsTypes(tablesTable, columnsTable);
        const rawResources = this.readRawResources(resourceTable);
        const rawRules = this.readRawRules(rulesTable);

        return this.createLintedRules(rawResources, rawRules, colTypeByColIdByTableId, userAttrs);
    }

    private findUserAttrs(rulesTable: grist.TableData) {
        let userAttrs = undefined;
        for (const userAttrsText of rulesTable.userAttributes) {
            if (userAttrsText !== "") {
                userAttrs = this.parseJSON(userAttrsText as string);
                break;
            }
        }
        console.info("userAttrs", userAttrs);
        return userAttrs;
    }


    findColumnsTypes(tablesTable: grist.TableData, columnsTable: grist.TableData): Map<string, Map<string, ColType>> {
        const tablesIdById = new Map<number, string>();
        tablesTable.id.forEach((id, index) => {
            tablesIdById.set(id, tablesTable.tableId[index] as string);
        });

        const colTypeByColIdByTableId = new Map<string, Map<string, ColType>>();
        columnsTable.id.forEach((_id, index) => {
            const colId = columnsTable.colId[index] as string;
            if (colId.startsWith("gristHelper_")) {
                return;
            }
            const tableId = tablesIdById.get(columnsTable.parentId[index] as number)!;
            const colTypeStr = columnsTable.type[index] as string;
            const widgetStr = columnsTable.widgetOptions[index] as string;
            let colType = this.parseColTypeStr(colTypeStr, widgetStr);
            if (colType !== null) {
                const colTypeByColId = getOrDefault(colTypeByColIdByTableId, tableId, _ => new Map<string, ColType>());
                colTypeByColId.set(colId, colType);
            }
        });
        return colTypeByColIdByTableId;
    }

    private parseColTypeStr(colTypeStr: string, widgetStr: string): ColType | null {
        switch (colTypeStr) {
            case "ManualSortPos":
                return null;
            case "Text":
            case "Numeric":
            case "Date":
            case "Int":
            case "Any":
            case "Bool":
                return {type: colTypeStr};
            case "Choice":
                const jsonWidget = JSON.parse(widgetStr);
                return {type: "Choice", values: jsonWidget["choices"]};
            default:
                const arr = colTypeStr.split(":");
                switch (arr[0]) {
                    case "Ref":
                        return {type: "Ref", tableId: arr[1]};
                    case "RefList":
                        return {type: "RefList", tableId: arr[1]};
                    case "DateTime":
                        return {type: "DateTime", timeZone: arr[1]};
                }
        }
        console.error("Unknown type", colTypeStr);
        return null;
    }

    createLintedRules(
        rawResources: RawResource[], rawRules: RawACLRule[],
        colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs?: UserAttrs): AtomicRule[] {

        const [rules, atomicRules] = this.createRules(rawResources, rawRules);

        const linter = createRulesLinter(colTypeByColIdByTableId, userAttrs);
        linter.lintRulesInPlace(rules);
        linter.lintAtomicRulesInPlace(atomicRules);

        return atomicRules;
    }

    readRawResources(resourceTable: grist.TableData): RawResource[] {
        const rawResources: RawResource[] = [];
        resourceTable.id.forEach((id: number, index: number) => {
            const resource = {
                id: id,
                tableId: resourceTable.tableId[index] as string,
                colIds: resourceTable.colIds[index] as string
            };
            rawResources.push(resource);
        });
        return rawResources;
    }

    readRawRules(rulesTable: grist.TableData): RawACLRule[] {
        const rawRules: RawACLRule[] = [];
        rulesTable.id.forEach((_id: number, index: number) => {
            const formulaJsonText = rulesTable.aclFormulaParsed[index] as string;
            const rawRule = {
                resource: rulesTable.resource[index] as number,
                aclFormula: rulesTable.aclFormula[index] as string,
                aclFormulaParsed: this.parseJSON(formulaJsonText),
                permissionsText: rulesTable.permissionsText[index] as string,
                memo: rulesTable.memo[index] as string,
                rulePos: rulesTable.rulePos[index] as number,
            };
            rawRules.push(rawRule);
        });
        return rawRules;
    }

    private parseJSON(jsonText: string) {
        if (jsonText !== "") {
            return JSON.parse(jsonText);
        } else {
            return "";
        }
    }

    createRules(rawResources: RawResource[], rawRules: RawACLRule[]): [ACLRule[], AtomicRule[]] {
        const resourceById = this.buildResourcesById(rawResources);

        // Transform raw rules
        const processor = RawACLRuleProcessor.create(resourceById);
        const rules = processor.processRawRules(rawRules);
        const atomicRules = new RulesAtomizer().atomizeRules(rules);
        return [rules, atomicRules];
    }

    private buildResourcesById(rawResources: RawResource[]): Map<number, Resource> {
        const resourceById = new Map<number, Resource>();
        for (const rawResource of rawResources) {
            const resource = new Resource(rawResource.tableId, rawResource.colIds.split(","));
            resourceById.set(rawResource.id, resource);
        }
        return resourceById;
    }
}

export class RulesExporter {
    async buildRows(docApi: grist.GristDocAPI): Promise<string[][]> {
        const atomicRules = await new RulesFactory().createAtomicRules(docApi);
        const rowsFactory = new RowsFactory();
        return rowsFactory.atomicRulesToCSVRows(atomicRules);
    }

    private async generateDocument(rows: any[][]): Promise<Uint8Array<ArrayBufferLike>> {
        const doc = new OdsDocument();
        const sheet = doc.addSheet("AtomicRules");

        sheet.addRow(rows[0], {
            bold: true,
            backgroundColor: "#DDDDDD",
            align: "center",
        });

        for (let row of rows.slice(1)) {
            sheet.addRow(row);
        }

        sheet.freezeRows(1);

        return await doc.save();
    }

    async downloadDocument(rows: any[][], name: string) {
        const bytes = await this.generateDocument(rows);
        const blob = new Blob([new Uint8Array(bytes)], {
            type: "application/vnd.oasis.opendocument.spreadsheet",
        });
        this.download(blob, name);
    }

    download(zipContent: Blob, suggestedName: string) {
        const url = URL.createObjectURL(zipContent);

        // begin horrible hack
        const a = document.createElement("a");
        a.href = url;
        a.download = suggestedName;

        document.body.appendChild(a);
        a.click();
        URL.revokeObjectURL(url);
        document.body.removeChild(a);
        // end horrible hack
    }
}

export async function exportRules(rows: string[][]) {
    const exporter = new RulesExporter();
    await exporter.downloadDocument(rows, "atomic_rules.ods")
}

export {GARHTMLPageHandler}