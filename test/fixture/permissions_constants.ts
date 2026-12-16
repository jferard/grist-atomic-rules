import {JSONType} from "../../src/garules-common";

export const PERMISSIONS: JSONType = ["And",
    ["Or",
        ["In", ["Attr", ["Attr", ["Name", "user"], "Team"], "PROFIL_CODE"], ["List", ["Const", "WSER"]]],
        ["And", ["Eq", ["Attr", ["Attr", ["Name", "user"], "Team"], "PROFIL_CODE"], ["Const", "VSER"]],
            ["Gt", ["Attr", ["Attr", ["Name", "user"], "Team"], "DELEGATION"],
                ["Attr", ["Name", "rec"], "ISER_DELEGATION"]]]],
    ["Eq", ["Attr", ["Name", "rec"], "SERVICE"], ["Attr", ["Attr", ["Name", "user"], "Team"], "SERVICE"]],
    ["Not", ["Attr", ["Name", "rec"], "IDIR_SIGN_DATE"]],
    ["Is", ["Attr", ["Name", "newRec"], "ISER_SIGN_DATE"], ["Const", null]]
];