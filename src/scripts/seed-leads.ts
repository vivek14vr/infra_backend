import { config } from "dotenv";
import { connect, Types } from "mongoose";

import { Employee, EmployeeSchema } from "../employees/employee.schema";
import { Enquiry, EnquirySchema } from "../enquiries/enquiry.schema";

config();

const showcaseLeads = [
  ["Aarav Mehta", "aarav.mehta@example.com", "+91 98765 12001", "Looking for a 3 BHK with good schools nearby and a budget around ₹1.5 Cr.", "aranya-house", "new"],
  ["Diya Kapoor", "diya.kapoor@example.com", "+91 98765 12002", "Please share the floor plans and possession timeline.", "mysa-heights", "contacted"],
  ["Rohan Malhotra", "rohan.malhotra@example.com", "+91 98765 12003", "Interested in a quiet premium home with green space.", "the-olive-courtyard", "qualified"],
  ["Meera Sharma", "meera.sharma@example.com", "+91 98765 12004", "Can I schedule a site visit this weekend?", "aranya-house", "new"],
  ["Kabir Singh", "kabir.singh@example.com", "+91 98765 12005", "Moving to Noida for work and need a home near the Expressway.", "mysa-heights", "contacted"],
  ["Ishita Verma", "ishita.verma@example.com", "+91 98765 12006", "Looking for an investment property with strong rental potential.", "the-olive-courtyard", "qualified"],
  ["Vivek Bansal", "vivek.bansal@example.com", "+91 98765 12007", "Please call me after 6 PM with available inventory.", "aranya-house", "new"],
  ["Ananya Rao", "ananya.rao@example.com", "+91 98765 12008", "Need a 2 or 3 BHK, ready to move, preferably close to the metro.", "mysa-heights", "closed"],
  ["Aditya Jain", "aditya.jain@example.com", "+91 98765 12009", "I would like pricing and payment plan details.", "the-olive-courtyard", "new"],
  ["Tanya Gupta", "tanya.gupta@example.com", "+91 98765 12010", "Can you recommend options for a first-time home buyer?", "aranya-house", "contacted"],
  ["Naman Arora", "naman.arora@example.com", "+91 98765 12011", "Looking for a larger home for a family of five.", "mysa-heights", "qualified"],
  ["Sneha Iyer", "sneha.iyer@example.com", "+91 98765 12012", "Please send the latest brochure and amenities list.", "the-olive-courtyard", "new"],
  ["Yash Khanna", "yash.khanna@example.com", "+91 98765 12013", "Interested in homes with a dedicated work-from-home room.", "aranya-house", "contacted"],
  ["Pooja Nair", "pooja.nair@example.com", "+91 98765 12014", "Is there any flexibility on the quoted price?", "mysa-heights", "closed"],
  ["Arjun Sethi", "arjun.sethi@example.com", "+91 98765 12015", "I am relocating next month and need possession before then.", "the-olive-courtyard", "new"],
  ["Neha Joshi", "neha.joshi@example.com", "+91 98765 12016", "Please compare the available units on higher floors.", "aranya-house", "qualified"],
  ["Kunal Oberoi", "kunal.oberoi@example.com", "+91 98765 12017", "Looking for a home with visitor parking and security.", "mysa-heights", "contacted"],
  ["Ritika Das", "ritika.das@example.com", "+91 98765 12018", "Would like to understand the maintenance charges.", "the-olive-courtyard", "new"],
  ["Harsh Vardhan", "harsh.vardhan@example.com", "+91 98765 12019", "Please arrange a call with a property specialist.", "aranya-house", "qualified"],
  ["Mahi Chawla", "mahi.chawla@example.com", "+91 98765 12020", "Interested in a calm neighbourhood with parks nearby.", "mysa-heights", "new"],
] as const;

async function seed(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required");

  const connection = await connect(uri);
  try {
    const enquiryModel = connection.model(Enquiry.name, EnquirySchema);
    const employeeModel = connection.model(Employee.name, EmployeeSchema);
    const activeEmployees = await employeeModel.find({ status: "active" }).select("_id").lean<{ _id: Types.ObjectId }[]>();

    let assignedCount = 0;
    for (const [index, [name, email, phone, message, projectSlug, status]] of showcaseLeads.entries()) {
      const assignedEmployeeId = activeEmployees.length > 0 && index % 3 !== 0
        ? activeEmployees[index % activeEmployees.length]._id
        : null;
      if (assignedEmployeeId) assignedCount += 1;

      await enquiryModel.updateOne(
        { email, source: "demo-showcase" },
        {
          $set: {
            name,
            phone,
            message,
            projectSlug,
            source: "demo-showcase",
            status,
            assignedEmployeeId,
            assignedAt: assignedEmployeeId ? new Date() : null,
          },
        },
        { upsert: true },
      );
    }

    console.log(`Seeded ${showcaseLeads.length} demo leads (${assignedCount} assigned, ${showcaseLeads.length - assignedCount} unassigned).`);
  } finally {
    await connection.disconnect();
  }
}

void seed().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
