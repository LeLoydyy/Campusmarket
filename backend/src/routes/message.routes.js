import { Router as MessageRouter } from "express";
import { getConversations, getMessageSummary, getMessages, markConversationRead, sendMessage } from "../controllers/message.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { validate, messageSchema } from "../middleware/validate.js";
 
const messageRouter = MessageRouter();
 
messageRouter.get("/", verifyToken, getConversations);
// Before "/:partnerId", so "summary" isn't read as a partner id.
messageRouter.get("/summary", verifyToken, getMessageSummary);
messageRouter.get("/:partnerId", verifyToken, getMessages);
messageRouter.post("/", verifyToken, validate(messageSchema), sendMessage);
messageRouter.put("/:partnerId/read", verifyToken, markConversationRead);
 
export { messageRouter as default };
