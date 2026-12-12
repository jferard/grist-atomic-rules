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

export type JSONPrimitive = null | boolean | number | string;
export type JSONType = JSONPrimitive | JSONType[] | { [key: string]: JSONType };

function isJSONPrimitive(jsonValue: unknown): jsonValue is JSONPrimitive {
    return jsonValue === null || typeof jsonValue === "boolean" ||
        typeof jsonValue === "number" || typeof jsonValue === "string";
}

/** straight from the table */
export interface RawACLRule {
    resource: number;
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

// https://github.com/gristlabs/grist-core/blob/main/sandbox/grist/predicate_formula.py#L18
/** raw nodes (aclFormulaParsed) **/
type UnaryNodeType =
    | "Not"
    | "Const"
    | "Name"
    | "Attr"
    | "Comment";

const UNARY_NODE_TYPES = new Set<string>(["Not", "Const", "Name", "Attr", "Comment"]);

type BinaryNodeType =
    "Add"
    | "Sub"
    | "Mult"
    | "Div"
    | "Mod"
    | "Eq"
    | "NotEq"
    | "Lt"
    | "LtE"
    | "Gt"
    | "GtE"
    | "Is"
    | "IsNot"
    | "In"
    | "NotIn";

const BINARY_NODE_TYPES = new Set<string>(["Add", "Sub", "Mult", "Div", "Mod", "Eq", "NotEq", "Lt", "LtE", "Gt", "GtE", "Is", "IsNot", "In", "NotIn"]);

type NaryNodeType =
    "And"
    | "Or"
    | "List";

const NARY_NODE_TYPES = new Set<string>(["And", "Or", "List"]);

type NodeType = UnaryNodeType | BinaryNodeType | NaryNodeType;
const NODE_TYPES = new Set<string>([...UNARY_NODE_TYPES, ...BINARY_NODE_TYPES, ...NARY_NODE_TYPES]);


function isNodeType(s: unknown): s is NodeType {
    return typeof s === "string" && NODE_TYPES.has(s);
}

export class RawNode {
    nodeType: NodeType;
    children: Array<RawNodeOrPrimitive>;

    constructor(nodeType: NodeType, children: Array<RawNodeOrPrimitive>) {
        this.nodeType = nodeType;
        this.children = children;
    }

    assertUnary() {
        if (this.children.length !== 1) {
            throw new Error(`${this.nodeType} node must have exactly one child`);
        }
    }

    assertBinary() {
        if (this.children.length !== 2) {
            throw new Error(`${this.nodeType} node must have exactly one child`);
        }
    }
}

type RawNodeOrPrimitive = RawNode | JSONPrimitive;

export class UnaryNode {
    nodeType: UnaryNodeType;
    child: NodeOrLeaf;

    constructor(nodeType: UnaryNodeType, child: NodeOrLeaf) {
        this.nodeType = nodeType;
        this.child = child;
    }
}

export class BinaryNode {
    nodeType: BinaryNodeType;
    child1: NodeOrLeaf;
    child2: NodeOrLeaf;

    constructor(nodeType: BinaryNodeType, child1: NodeOrLeaf, child2: NodeOrLeaf) {
        this.nodeType = nodeType;
        this.child1 = child1;
        this.child2 = child2;
    }
}

export class NaryNode {
    nodeType: NaryNodeType;
    children: Array<NaryNodeOrLeaf>;

    constructor(nodeType: NaryNodeType, children: Array<NaryNodeOrLeaf>) {
        this.nodeType = nodeType;
        this.children = children;
    }
}

type Node = UnaryNode | BinaryNode | NaryNode;

/** Everything that is not a And/Or/Not node */
export interface Leaf {
    value: string;
    objDeps: Set<string>;
    node: RawNodeOrPrimitive; // the underlying node
}

type NodeOrLeaf = Node | Leaf;
type NaryNodeOrLeaf = NaryNode | Leaf;

function isLeaf(node: NodeOrLeaf): node is Leaf {
    return "value" in node;
}

const LINTER_CODES = {
    "ACL001": "Missing memo"
};

type LinterCode = keyof typeof LINTER_CODES;

/** Represents a Grist rule */
export class ACLRule {
    resource: Resource;
    node: NaryNodeOrLeaf;
    permissions: Set<Permission>;
    memo: string;
    pos: number;
    linterCodes: LinterCode[];

    constructor(resource: Resource, node: NaryNodeOrLeaf, permissions: Set<Permission>, memo: string, pos: number, linterCodes: LinterCode[] = []) {
        this.resource = resource;
        this.node = node;
        this.permissions = permissions;
        this.memo = memo;
        this.pos = pos;
        this.linterCodes = linterCodes;
    }
}

/** Represents an atomic rule */
export class AtomicRule {
    resource: OneColResource;
    node: NaryNodeOrLeaf;
    permission: Permission;
    memo: string;
    pos: number;
    linterCodes: string[];

    constructor(resource: OneColResource, node: NaryNodeOrLeaf, permission: Permission, memo: string, pos: number, linterCodes: string[] = []) {
        this.resource = resource;
        this.node = node;
        this.permission = permission;
        this.memo = memo;
        this.pos = pos;
        this.linterCodes = linterCodes;
    }

    static compare(a: AtomicRule, b: AtomicRule): number {
        const cmpTable = OneColResource.compareTable(a.resource.tableId, b.resource.tableId);
        if (cmpTable !== 0) {
            return cmpTable;
        }

        const cmpCol = OneColResource.compareCol(a.resource.colId, b.resource.colId);
        if (cmpCol !== 0) {
            return cmpCol;
        }

        return 0;
    }
}


export class Resource {
    tableId: string;
    colIds: string[];

    constructor(tableId: string, colIds: string[]) {
        this.tableId = tableId;
        this.colIds = colIds;
    }
}

export class OneColResource {
    tableId: string;
    colId: string;

    constructor(tableId: string, colId: string) {
        this.tableId = tableId;
        this.colId = colId;
    }

    static compareTable(a: string, b: string): number {
        return this.#compare(a, b);
    }

    static compareCol(a: string, b: string): number {
        return this.#compare(a, b);
    }

    static #compare(a: string, b: string): number {
        if (a === b) {
            return 0;
        }
        if (b === "*") {  // "*" is always greatest, so a < b
            return -1;
        }
        if (a === "*") {   // "*" is always greatest, so a > b
            return 1;
        }
        return a < b ? -1 : 1;
    }
}

export class Permission {
    private static pool = new Map<CrudLitteral, Map<boolean, Permission>>();
    readonly code: CrudLitteral;
    readonly value: boolean;

    private constructor(code: CrudLitteral, value: boolean) {
        this.code = code;
        this.value = value;
    }

    static of(code: CrudLitteral, value: boolean): Permission {
        let instanceByValue = this.pool.get(code);
        if (instanceByValue === undefined) {
            instanceByValue = new Map<boolean, Permission>();
            this.pool.set(code, instanceByValue);
        }

        let instance = instanceByValue.get(value);
        if (instance === undefined) {
            instance = new Permission(code, value);
            instanceByValue.set(value, instance);
        }
        return instance;
    }

    static cmp(p1: Permission, p2: Permission) {
        const compareStrings = new Intl.Collator().compare;
        const compareBooleans = (a: boolean, b: boolean) => Number(a) - Number(b);
        let c = compareStrings(p1.code, p2.code);
        if (c == 0) {
            return compareBooleans(p1.value, p2.value);
        } else {
            return c;
        }
    }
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
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "user.Access == OWNER", objDeps: new Set(["user"]), node: new RawNode(
            "Eq", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Access"]), new RawNode("Name", ["OWNER"])]
            )
        },
        parseACLPermissionsText("+CRUD"),
        "fixed default rules (OWNER)",
        DEFAULT_POS
    ),
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "user.Access == EDITOR", objDeps: new Set(["user"]), node: new RawNode("Eq", [])},
        parseACLPermissionsText("+CRUD"),
        "fixed default rules (EDITOR)",
        DEFAULT_POS
    ),
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "user.Access == VIEWER", objDeps: new Set(["user"]), node: new RawNode("Eq", [])},
        parseACLPermissionsText("+R-CUD"),
        "fixed default rules (VIEWER)",
        DEFAULT_POS
    ),
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "*", objDeps: new Set(), node: new RawNode("Eq", [])},
        parseACLPermissionsText("-CRUD"),
        "fixed default rules (all)",
        DEFAULT_POS
    ),
];


export const RESERVED_NAMES = new Set<string>(["user", "rec", "newRec", "choice"]);

/** Mapping right code → label */
export const OPERATION_BY_CODE: Record<CrudLitteral, string> = {
    C: "Create",
    R: "Read",
    U: "Update",
    D: "Delete",
    S: "Structure",
};

export class RawNodeFactory {
    /**
     * Converts a JSON value into RawNodeOrPrimitive
     * Recursive.
     */
    toRawNode(jsonValue: JSONType): RawNodeOrPrimitive {
        if (isJSONPrimitive(jsonValue)) {
            return jsonValue;
        }

        if (Array.isArray(jsonValue)) {
            const [nodeType, ...args] = jsonValue;
            if (!isNodeType(nodeType)) {
                throw new Error(`Invalid node type: ${nodeType}`);
            }
            return new RawNode(
                nodeType,
                args.map(arg => this.toRawNode(arg as JSONType))
            );
        }

        throw new Error(`Dictionary not supported in toRawNode: ${JSON.stringify(jsonValue)}`);
    }
}

export class NodeCleaner {
    /**
     * Cleans a node. Applies expand then reduce.
     */
    cleanNode(node: NaryNodeOrLeaf): NaryNodeOrLeaf {
        const expanded = this.expand(node);
        return this.reduce(expanded);
    }

    /** Expands Or / And */
    expand(node: NaryNodeOrLeaf): NaryNodeOrLeaf {
        if (isLeaf(node)) {
            return node;
        }

        const nodeType = node.nodeType;

        if (nodeType === "Or") {
            const expandedChildren = node.children.map(c => this.expand(c));
            return new NaryNode("Or", expandedChildren);
        }
        if (nodeType === "And") {
            const expandedChildren = node.children.map(c => this.expand(c));
            let tracks: NaryNode[] = [new NaryNode("And", [])];
            for (const child of expandedChildren) {
                if (isLeaf(child)) {
                    tracks.forEach(t => (t.children).push(child));
                } else if (child.nodeType === "Or") {
                    // multiplication of paths
                    const newTracks: NaryNode[] = [];
                    for (const track of tracks) {
                        for (const grand of child.children) {
                            newTracks.push(
                                new NaryNode(track.nodeType, [...track.children, grand])
                            );
                        }
                    }
                    tracks = newTracks;
                } else { // And or any node
                    tracks.forEach(t => t.children.push(child));
                }
            }
            if (tracks.length === 1) { // we didn't find any and + or
                return node
            } else {
                return new NaryNode("Or", tracks);
            }
        }

        // any other node => return the node
        return node;
    }

    /** Reduces same types */
    reduce(node: NaryNodeOrLeaf): NaryNodeOrLeaf {
        if (isLeaf(node)) {
            return node;
        }

        const nodeType = node.nodeType;

        if (nodeType === "Or") {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<NaryNodeOrLeaf> = [];
            for (const child of reducedChildren) {
                if (isLeaf(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === "Or") {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new NaryNode("Or", newChildren);
        }

        if (nodeType === "And") {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<NaryNodeOrLeaf> = [];
            for (const child of reducedChildren) {
                if (isLeaf(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === "And") {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new NaryNode("And", newChildren);
        }

        return node;
    }
}


type CrudLitteral = "C" | "R" | "U" | "D" | "S";

function isCrudLitteral(ch: string): ch is CrudLitteral {
    return ["C", "R", "U", "D", "S"].includes(ch);
}


export class RawACLRuleProcessor {
    private resourceById: Map<number, Resource>;
    private translator: LeafTranslator;
    private factory: RawNodeFactory;
    private cleaner: NodeCleaner;

    static create(resourceById: Map<number, Resource>): RawACLRuleProcessor {
        return new RawACLRuleProcessor(
            resourceById, new LeafTranslator(), new RawNodeFactory(), new NodeCleaner());
    }

    private constructor(resourceById: Map<number, Resource>, translator: LeafTranslator, factory: RawNodeFactory, cleaner: NodeCleaner) {
        this.resourceById = resourceById;
        this.translator = translator;
        this.factory = factory;
        this.cleaner = cleaner;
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
        let finalNode = this.#extractNode(rawRule);
        const permissions = parseACLPermissionsText(rawRule.permissionsText);
        const memo = rawRule.memo;
        const pos = rawRule.rulePos;

        return new ACLRule(resource, finalNode, permissions, memo, pos);
    }

    #extractNode(rawRule: RawACLRule): NaryNodeOrLeaf {
        const rawNode = this.factory.toRawNode(rawRule.aclFormulaParsed);
        const node = this.translator.replaceLeaves(rawNode);
        return this.cleaner.cleanNode(node);
    }
}

export class RulesAtomizer {
    atomizeRules(rules: ACLRule[]) {
        return rules.flatMap(rule => this.atomizeRule(rule));
    }

    atomizeRule(aclRule: ACLRule): AtomicRule[] {
        const finalNode = aclRule.node;
        if (finalNode instanceof NaryNode && finalNode.nodeType === "Or") {
            // each node Or is split into several rules
            const result: AtomicRule[] = [];
            for (const child of finalNode.children) {
                result.push(...this.#toAtomic(aclRule, child));
            }
            return result;
        } else {
            return this.#toAtomic(aclRule, finalNode);
        }
    }

    #toAtomic(aclRule: ACLRule, child: NaryNode | Leaf): AtomicRule[] {
        const result: AtomicRule[] = [];
        for (const colId of aclRule.resource.colIds) {
            const resource = new OneColResource(aclRule.resource.tableId, colId);
            for (const permission of [...aclRule.permissions].sort(Permission.cmp)) {
                result.push(new AtomicRule(
                    resource, child, permission, aclRule.memo, aclRule.pos, [...aclRule.linterCodes]
                ));
            }
        }
        return result;
    }
}

export class LeafTranslator {
    /** Translates RawNode to Node */
    private static readonly BINOP_BY_NODE_TYPE: Record<string, string> = {
        Add: "+", Sub: "-", Mult: "*", Div: "/", Mod: "%",
        Eq: "==", NotEq: "!=", Lt: "<", LtE: "<=", Gt: ">", GtE: ">=",
        Is: "is", IsNot: "is not", In: "in", NotIn: "not in",
    };

    private static readonly UNOP_BY_NODE_TYPE: Record<string, string> = {
        Not: "not",
    };

    replaceLeaves(node: RawNodeOrPrimitive): NaryNodeOrLeaf {
        if (isJSONPrimitive(node)) {
            // JSON primitive (null, bool, number, string)
            return this.primitiveToLeaf(node);
        }

        const nodeType = node.nodeType;
        switch (nodeType) {
            case "Or":
            case "And":
                return new NaryNode(
                    nodeType,
                    node.children.map(c => this.replaceLeaves(c))
                );

            case "Not":
                return this.#translateNot(node);

            case "In":
                return this.#expandInNotIn(node, "Or", "Eq");

            case "NotIn":
                return this.#expandInNotIn(node, "And", "NotEq");

            default:
                if (LeafTranslator.BINOP_BY_NODE_TYPE[nodeType]) {
                    return this.translateBinaryOp(node);
                } else if (LeafTranslator.UNOP_BY_NODE_TYPE[nodeType]) {
                    return this.translateUnaryOp(node); // should not happen since Not is the only unary operator
                } else { // default case
                    return this.primitiveToLeaf(node);
                }
        }
    }

    #translateNot(node: RawNode): NaryNodeOrLeaf {
        const child = node.children[0];
        if (isJSONPrimitive(child)) {
            return this.translateUnaryOp(node);
        }

        if (child.nodeType === "Not") {
            // double not
            return this.replaceLeaves(child.children[0]);
        } else if (child.nodeType === "And") {
            // De Morgan law : not (a and b) = not a or not b
            return this.replaceLeaves(
                new RawNode("Or", child.children.map(gr => new RawNode("Not", [gr])))
            );
        }
        if (child.nodeType === "Or") {
            // De Morgan law : not (a or b) = not a and not b
            return this.replaceLeaves(
                new RawNode("And", child.children.map(gr => new RawNode("Not", [gr])))
            );
        }
        return this.translateUnaryOp(node);
    }

    #expandInNotIn(node: RawNode, rootNodeType: NodeType, cmpNodeType: NodeType): NaryNodeOrLeaf {
        const [value, container] = node.children;
        if (isJSONPrimitive(container)) {
            return this.translateBinaryOp(node);
        }

        if (container.nodeType === "List") {
            if (container.children.length === 1) {
                const eqNode = new RawNode(cmpNodeType, [value, container.children[0]]);
                return this.replaceLeaves(eqNode);
            } else {
                const orNode = new RawNode(
                    rootNodeType,
                    container.children.map(v => new RawNode(cmpNodeType, [value, v]))
                );
                return this.replaceLeaves(orNode);
            }
        } else {
            return this.translateBinaryOp(node);
        }
    }

    private translateBinaryOp(node: RawNode): Leaf {
        node.assertBinary();
        const left = this.replaceLeaves(node.children[0]) as Leaf;
        const right = this.replaceLeaves(node.children[1]) as Leaf;
        const operator = LeafTranslator.BINOP_BY_NODE_TYPE[node.nodeType];
        return {
            value: `${left.value} ${operator} ${right.value}`,
            objDeps: new Set([...left.objDeps, ...right.objDeps]),
            node: node,
        };
    }

    private translateUnaryOp(node: RawNode): Leaf {
        node.assertUnary();
        let child = node.children[0];
        const inner = this.replaceLeaves(child) as Leaf;
        const operator = LeafTranslator.UNOP_BY_NODE_TYPE[node.nodeType];
        let value;
        if (this.hasPriorityOverNot(child)) {
            value = `${operator} ${inner.value}`;
        } else {
            value = `${operator} (${inner.value})`; // should not happen: every other operator has precedence.
        }
        return {
            value: value,
            objDeps: new Set(inner.objDeps),
            node: node,
        };
    }

    private primitiveToLeaf(node: RawNodeOrPrimitive): Leaf {
        if (node instanceof RawNode) {
            const nt = node.nodeType;
            if (nt === "Name") {
                const name = node.children[0] as string;
                if (RESERVED_NAMES.has(name)) {
                    return {value: name, objDeps: new Set([name]), node: node};
                }
                return {value: name, objDeps: new Set(), node: node};
            }
            if (nt === "Attr") {
                const obj = this.primitiveToLeaf(node.children[0] as any);
                const attr = node.children[1] as string;
                return {
                    value: `${obj.value}.${attr}`,
                    objDeps: new Set(obj.objDeps),
                    node: node,
                };
            }
            if (nt === "Const") {
                const constVal = node.children[0] as JSONPrimitive;
                return {value: JSON.stringify(constVal), objDeps: new Set(), node: node};
            }
            // fallback
            return {value: `err${JSON.stringify(node)}`, objDeps: new Set(), node: node};
        } else {
            // primitive JSON
            return {value: String(node), objDeps: new Set(), node: node};
        }
    }

    private hasPriorityOverNot(child: RawNodeOrPrimitive) {
        if (isJSONPrimitive(child)) {
            return true;
        }
        // https://docs.python.org/3/reference/expressions.html#operator-precedence
        return !(["Or", "And"].includes(child.nodeType));
    }
}

export class AtomicRulesHelper {
    hasRecOrNewRec(node: NaryNodeOrLeaf): { hasRec: boolean; hasNewRec: boolean } {
        let hasRec = false;
        let hasNewRec = false;

        const walk = (node: NaryNodeOrLeaf): void => {
            if (isLeaf(node)) {
                if (node.objDeps.has("rec")) {
                    hasRec = true;
                } else if (node.objDeps.has("newRec")) {
                    hasNewRec = true;
                }
                return;
            }

            // n is a Node (type "And" ou "Or")
            for (const child of node.children) {
                walk(child);
            }
        };

        walk(node);

        return {hasRec: hasRec, hasNewRec: hasNewRec};
    }

    /**
     * Search for users (`user.*`) and records (`rec.*` ou `newRec.*`)
     *
     * Returns two arrays `[recExpressions, userExpressions]`
     */
    findUsersAndRecs(node: NaryNodeOrLeaf): { recs: string[]; users: string[] } {
        const users: Set<string> = new Set();
        const recs: Set<string> = new Set();

        const walk = (node: NaryNodeOrLeaf): void => {
            if (isLeaf(node)) {
                if (node.objDeps.has("rec") || node.objDeps.has("newRec")) {
                    recs.add(node.value);
                } else if (node.objDeps.has("user")) {
                    users.add(node.value);
                } else {
                    recs.add(node.value);
                }
                return;
            }

            // n is a Node (type "And" ou "Or")
            for (const child of node.children) {
                walk(child);
            }
        };

        walk(node);

        // If np dependency, joker "*"
        if (users.size === 0) {
            users.add("*");
        }
        if (recs.size === 0) {
            recs.add("*");
        }

        return {recs: Array.from(recs).sort(), users: Array.from(users).sort()};
    }
}

export class RulesLinter {
    lintRulesInPlace(rules: ACLRule[]) {
        const helper = new AtomicRulesHelper();
        for (const rule of rules) {
            this.lintRuleInPlace(rule);
        }
    }

    lintRuleInPlace(rule: ACLRule) {
        if (rule.memo === "") {
            rule.linterCodes.push("ACL001"); // missing memo
        }
    }
}

const ALLOWED = "✅";
const FORBIDDEN = "❌";

export class RowsFactory {
    /** Create rows */
    createRows(rawResources: RawResource[], rawRules: RawACLRule[]) {
        const helper = new AtomicRulesHelper();
        const resourceById = this.#buildResourcesById(rawResources);

        // Transform raw rules
        const processor = RawACLRuleProcessor.create(resourceById);
        const rules = processor.processRawRules(rawRules);
        new RulesLinter().lintRulesInPlace(rules);

        const atomicRules = new RulesAtomizer().atomizeRules(rules);


        // Generate CSV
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
        ];
        rows.push(header);

        let n = 0;
        for (const rule of atomicRules) {
            const {recs, users} = helper.findUsersAndRecs(rule.node);
            const usersExpression = users.join(" and ") || "*";
            const recExpression = recs.join(" and ") || "*";

            const operation = OPERATION_BY_CODE[rule.permission.code];
            n += 1;
            rows.push([
                n.toString(),
                usersExpression,
                operation ?? "",
                rule.resource.tableId,
                rule.resource.colId,
                recExpression,
                rule.permission.value ? ALLOWED : FORBIDDEN,
                rule.memo,
                rule.linterCodes.join(", ")
            ]);
        }
        return rows;
    }

    #buildResourcesById(rawResources: RawResource[]): Map<number, Resource> {
        const resourceById = new Map<number, Resource>();
        for (const rawResource of rawResources) {
            const resource = new Resource(rawResource.tableId, rawResource.colIds.split(","));
            resourceById.set(rawResource.id, resource);
        }
        return resourceById;
    }
}

export class RulesExporter {
    async buildRows(docApi: grist.GristDocAPI) {
        const resourceTable = await docApi.fetchTable("_grist_ACLResources");
        const rawResources: RawResource[] = [];
        resourceTable.id.forEach((id: number, index: number) => {
            const resource = {
                id: id,
                tableId: resourceTable.tableId[index] as string,
                colIds: resourceTable.colIds[index] as string
            };
            rawResources.push(resource);
        });

        const rulesTable = await docApi.fetchTable("_grist_ACLRules");
        const rawRules: RawACLRule[] = [];
        rulesTable.id.forEach((_id: number, index: number) => {
            const jsonText = rulesTable.aclFormulaParsed[index] as string;
            let json;
            if (jsonText !== "") {
                json = JSON.parse(jsonText);
            } else {
                json = ""
            }
            const rawRule = {
                resource: rulesTable.resource[index] as number,
                aclFormulaParsed: json,
                permissionsText: rulesTable.permissionsText[index] as string,
                memo: rulesTable.memo[index] as string,
                rulePos: rulesTable.rulePos[index] as number,
            };
            rawRules.push(rawRule);
        });

        const rowsFactory = new RowsFactory();
        return rowsFactory.createRows(rawResources, rawRules);
    }

    async #generateDocument(rows: any[][]): Promise<Uint8Array<ArrayBufferLike>> {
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
        const bytes = await this.#generateDocument(rows);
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