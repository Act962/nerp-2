import { createBookFolder } from "./create";
import { deleteBookFolder } from "./delete";
import { listBookFolders } from "./list";
import { moveBookFolder } from "./move";
import { updateBookFolder } from "./update";

export const bookFolderRoutes = {
  list: listBookFolders,
  create: createBookFolder,
  update: updateBookFolder,
  move: moveBookFolder,
  delete: deleteBookFolder,
};
